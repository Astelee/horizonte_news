// Portal horizontenews.app.br — SEO dinâmico, prévias sociais e sitemaps.
//
//   GET /materia/{id}[/{slug}]   matéria com <title>, descrição, canonical, Open Graph,
//                                dados estruturados NewsArticle e o texto no HTML
//                                (Google, WhatsApp, Facebook, X e Telegram não precisam
//                                executar JavaScript para entender a página)
//   GET /                        home com a lista de notícias no HTML
//   GET /categoria/{slug}        categoria com a lista de notícias no HTML
//   GET /sitemap.xml             início, categorias, páginas e as 1000 matérias mais recentes
//   GET /sitemap-news.xml        matérias das últimas 48 h (formato Google News)
//   GET /portal-feed.json        dados da home/categorias/vídeos/mais lidas/banner, em cache no
//                                Cloudflare (poupa as leituras gratuitas do Firestore)
//   GET /portal-ranking.json     Top 10 público do ranking (só campos públicos),
//                                em cache no Cloudflare
//
// O HTML-base vem do próprio Firebase Hosting (/index.html); o Worker só injeta as tags
// e o texto da matéria. Depois de carregar, o JavaScript do portal assume a página.
// Respostas ficam em cache no Cloudflare por alguns minutos para economizar leituras
// do Firestore.

import { escapeHtml, plainText, previewImage } from './share.js';
import { SECURITY_HEADERS, CSP_PORTAL } from './util.js';

const DEFAULT_HOST = 'horizontenews.app.br';
const SITE_NAME = 'Horizonte News';
const POST_ID = /^[A-Za-z0-9_-]{1,100}$/;

// Mantenha igual a public/portal/js/config.js (categorias do app).
export const CATEGORIES = [
  ['Horizonte', 'horizonte'], ['Pacajus', 'pacajus'], ['Itaitinga', 'itaitinga'],
  ['Chorozinho', 'chorozinho'], ['Ceará', 'ceara'], ['Brasil', 'brasil'], ['Mundo', 'mundo'],
  ['Esportes', 'esportes'], ['Saúde', 'saude'], ['Entretenimento', 'entretenimento'],
];
const SLUG_RE = /^[a-z0-9-]+$/;

/** Normaliza docs da coleção `categories` para pares [nome, slug], na ordem
 *  de exibição. Ignora doc sem nome, com slug inválido ou inativo
 *  (active === false); sem `order`, vai para o fim. O doc ID vale como slug
 *  quando o campo `slug` está ausente ou inválido. */
export function normalizeCategories(docs) {
  const list = [];
  for (const d of Array.isArray(docs) ? docs : []) {
    const name = typeof d?.name === 'string' ? d.name.trim() : '';
    const slug = typeof d?.slug === 'string' && SLUG_RE.test(d.slug) ? d.slug
      : typeof d?.id === 'string' && SLUG_RE.test(d.id) ? d.id : '';
    if (!name || !slug || d?.active === false) continue;
    list.push({ name, slug, order: typeof d?.order === 'number' ? d.order : 1e9 });
  }
  return list.sort((a, b) => a.order - b.order).map(({ name, slug }) => [name, slug]);
}

const PAGES = ['videos', 'sobre', 'contato', 'anuncie', 'privacidade', 'termos'];

const CACHE_OK = 300; // segundos
const CACHE_404 = 60;
const NEWS_WINDOW_MS = 48 * 3600 * 1000;

// ── Utilidades ──────────────────────────────────────────────────────────────
export function slugify(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70).replace(/-+$/, '');
}
export const postSlug = (post) => slugify(post?.titulo) || 'noticia';

const xmlEscape = (v) => String(v ?? '').replace(/[<>&"']/g, (c) =>
  ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));
const iso = (d) => (d instanceof Date && !Number.isNaN(d.getTime()) ? d.toISOString() : '');
const categoryOf = (post, categories = CATEGORIES) => {
  const name = typeof post?.categoria === 'string' ? post.categoria
    : Array.isArray(post?.categorias) ? String(post.categorias[0] || '') : '';
  const found = categories.find(([n]) => n === name);
  return found ? { name: found[0], slug: found[1] } : null;
};

/** Texto puro da matéria em parágrafos (seguro: tudo escapado). */
export function contentToParagraphs(content, maxChars = 60000) {
  const text = String(content || '')
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\s*br\s*\/?>|<\/(p|div|h[1-6]|li|blockquote|tr)>/gi, '\n\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
    .slice(0, maxChars);
  return text.split(/\n\s*\n+/).map((b) => b.replace(/\s+/g, ' ').trim()).filter(Boolean)
    .map((b) => `<p>${escapeHtml(b)}</p>`).join('');
}

// ── Sitemaps ────────────────────────────────────────────────────────────────
export function renderSitemap({ host, posts, categories = CATEGORIES }) {
  const base = `https://${host}`;
  const urls = [`<url><loc>${base}/</loc><changefreq>hourly</changefreq><priority>1.0</priority></url>`];
  for (const [, slug] of categories) {
    urls.push(`<url><loc>${base}/categoria/${slug}</loc><changefreq>hourly</changefreq><priority>0.7</priority></url>`);
  }
  for (const p of PAGES) urls.push(`<url><loc>${base}/${p}</loc><changefreq>yearly</changefreq><priority>0.3</priority></url>`);
  for (const post of posts) {
    const last = iso(post.atualizadoEm) || iso(post.publicadoEm);
    urls.push(`<url><loc>${xmlEscape(`${base}/materia/${post.id}/${postSlug(post)}`)}</loc>${last ? `<lastmod>${last}</lastmod>` : ''}</url>`);
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}

export function renderNewsSitemap({ host, posts, nowMs }) {
  const base = `https://${host}`;
  const items = posts
    .filter((p) => p.publicadoEm instanceof Date && nowMs - p.publicadoEm.getTime() <= NEWS_WINDOW_MS)
    .map((p) => `<url><loc>${xmlEscape(`${base}/materia/${p.id}/${postSlug(p)}`)}</loc><news:news>`
      + `<news:publication><news:name>${SITE_NAME}</news:name><news:language>pt</news:language></news:publication>`
      + `<news:publication_date>${iso(p.publicadoEm)}</news:publication_date>`
      + `<news:title>${xmlEscape(plainText(p.titulo, 200))}</news:title></news:news></url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">\n${items.join('\n')}\n</urlset>\n`;
}

// ── Injeção no HTML do Hosting ──────────────────────────────────────────────
function stripHead(html) {
  return html
    .replace(/<title>[\s\S]*?<\/title>/i, '')
    .replace(/<meta\s+name="(?:description|robots)"[^>]*>/gi, '')
    .replace(/<link\s+rel="canonical"[^>]*>/gi, '')
    .replace(/<meta\s+property="og:(?:title|description|image|url|type)"[^>]*>/gi, '')
    .replace(/<meta\s+name="twitter:[^"]*"[^>]*>/gi, '');
}

export function injectPage(template, { headTags, bodyHtml }) {
  let html = stripHead(template).replace('</head>', () => `${headTags}\n</head>`);
  if (bodyHtml != null) {
    html = html.replace(/(<main id="app"[^>]*>)[\s\S]*?(<\/main>)/, (_, a, b) => a + bodyHtml + b);
  }
  return html;
}

function buildHead({ title, description, url, image, type = 'website', robots, published, jsonld }) {
  const t = escapeHtml(title), d = escapeHtml(description), u = escapeHtml(url);
  const img = image ? escapeHtml(image) : '';
  return [
    `<title>${t}</title>`,
    `<meta name="description" content="${d}" />`,
    `<meta name="robots" content="${escapeHtml(robots)}" />`,
    `<link rel="canonical" href="${u}" />`,
    `<meta property="og:type" content="${type}" />`,
    `<meta property="og:title" content="${t}" />`,
    `<meta property="og:description" content="${d}" />`,
    `<meta property="og:url" content="${u}" />`,
    img && `<meta property="og:image" content="${img}" />`,
    img && '<meta property="og:image:width" content="1200" /><meta property="og:image:height" content="630" />',
    published && `<meta property="article:published_time" content="${escapeHtml(published)}" />`,
    '<meta name="twitter:card" content="summary_large_image" />',
    `<meta name="twitter:title" content="${t}" />`,
    `<meta name="twitter:description" content="${d}" />`,
    img && `<meta name="twitter:image" content="${img}" />`,
    jsonld && `<script id="jsonld" type="application/ld+json">${JSON.stringify(jsonld).replace(/</g, '\\u003c')}</script>`,
  ].filter(Boolean).join('\n');
}

export function renderPostPage({ template, post, id, host, categories = CATEGORIES }) {
  const base = `https://${host}`;
  const slug = postSlug(post);
  const url = `${base}/materia/${id}/${slug}`;
  const title = plainText(post.titulo, 120) || SITE_NAME;
  const description = plainText(post.resumo, 200) || plainText(post.conteudo, 200) || 'Leia a matéria completa no Horizonte News.';
  const image = previewImage(post, host);
  const published = iso(post.publicadoEm);
  const modified = iso(post.atualizadoEm) || published;
  const cat = categoryOf(post, categories);
  const crumbs = [{ name: 'Início', path: '/' }, ...(cat ? [{ name: cat.name, path: `/categoria/${cat.slug}` }] : []), { name: title, path: `/materia/${id}/${slug}` }];
  const jsonld = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'NewsArticle', headline: title.slice(0, 110), description, image: [image],
        ...(published ? { datePublished: published } : {}), ...(modified ? { dateModified: modified } : {}),
        inLanguage: 'pt-BR', mainEntityOfPage: url, ...(cat ? { articleSection: cat.name } : {}),
        author: [post.autorNome ? { '@type': 'Person', name: post.autorNome } : { '@type': 'Organization', name: SITE_NAME }],
        publisher: { '@type': 'NewsMediaOrganization', name: SITE_NAME, logo: { '@type': 'ImageObject', url: `${base}/noticia/icon.png` } },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: base + c.path })),
      },
    ],
  };
  const headTags = buildHead({ title: `${title} | ${SITE_NAME}`, description, url, image, type: 'article', robots: 'index,follow,max-image-preview:large', published, jsonld });
  // Legenda da foto de capa (campo `capaLegenda` no doc; ausente em matérias
  // antigas = sem <figcaption>). A figura da capa também passa a ir no
  // pré-render (antes só o texto ia) — mesma marcação do portal.
  const caption = typeof post.capaLegenda === 'string' ? post.capaLegenda.trim() : '';
  const cover = post.capaUrl
    ? `<figure class="cover"><img src="${escapeHtml(post.capaUrl)}" alt="${escapeHtml(title)}" loading="lazy" decoding="async">${caption ? `<figcaption>${escapeHtml(caption)}</figcaption>` : ''}</figure>`
    : '';
  // A seção de comentários é preenchida pelo cliente (comments.js): o texto
  // dos comentários não vai no pré-render (são interativos e mudam sempre),
  // mas o ponto de montagem existe aqui para o DOM pré-renderizado bater
  // com o do cliente.
  const bodyHtml = `<div class="wrap narrow"><article class="article">`
    + `<h1 class="article__title">${escapeHtml(title)}</h1>`
    + (post.resumo ? `<p class="article__sub">${escapeHtml(plainText(post.resumo, 300))}</p>` : '')
    + `<p class="byline">${post.autorNome ? `Por ${escapeHtml(post.autorNome)} · ` : ''}<time datetime="${published}">${published.slice(0, 10)}</time></p>`
    + `${cover}<div class="prose">${contentToParagraphs(post.conteudo)}</div><section class="block" id="comments"></section></article></div>`;
  return injectPage(template, { headTags, bodyHtml });
}

export function renderNotFoundPage({ template, host, title = `Matéria não encontrada | ${SITE_NAME}`, description = 'Esta matéria não está disponível.' }) {
  const headTags = buildHead({
    title, description,
    url: `https://${host}/`, robots: 'noindex,follow',
  });
  return injectPage(template, { headTags, bodyHtml: null });
}

const HOME_POSTS = 12; // últimas notícias no pré-render da home
const CATEGORY_POSTS = 12; // notícias por página no pré-render da categoria
const logoUrl = (host) => `https://${host}/noticia/icon.png`;
const dateShort = (isoDate) => String(isoDate || '').slice(0, 10);

/** Item da lista de notícias, com a mesma marcação do portal (render.js `row`). */
const hasVideo = (p) => typeof p?.videoUrl === 'string' && p.videoUrl.trim() !== '';

/** Quadro do vídeo como imagem — mesmo método do app e do portal (api.js
 *  `videoThumb`): .../video/upload/so_1/.../arq.jpg. Só vídeos do Cloudinary
 *  geram thumb; qualquer outra URL devolve '' (sem inventar thumbnail). */
export function videoThumb(url, second = 1) {
  if (!url || !/^https:\/\/res\.cloudinary\.com\//i.test(url) || !url.includes('/video/upload/')) return '';
  const noQuery = url.split('?')[0];
  const out = noQuery.replace('/video/upload/', `/video/upload/so_${second}/`);
  return out.replace(/\.[A-Za-z0-9]+$/, '') + '.jpg';
}
function listRow(p) {
  const url = `/materia/${p.id}/${postSlug(p)}`;
  const img = p.capaUrl
    ? `<div class="row__img"><img src="${escapeHtml(p.capaUrl)}" alt="${escapeHtml(plainText(p.titulo, 120))}" loading="lazy" decoding="async">${hasVideo(p) ? '<span class="play play--sm" aria-label="Vídeo"></span>' : ''}</div>` : '';
  return `<article class="row"><a href="${escapeHtml(url)}" data-link>${img}`
    + `<div class="row__body">${p.categoria ? `<span class="badge">${escapeHtml(p.categoria)}</span>` : ''}`
    + `<h3>${escapeHtml(plainText(p.titulo, 140))}</h3>`
    + `<span class="meta">${p.autorNome ? `${escapeHtml(p.autorNome)} · ` : ''}<time datetime="${escapeHtml(p.publicadoEm || '')}">${dateShort(p.publicadoEm)}</time></span>`
    + `</div></a></article>`;
}

/** Cartão da grade de categoria, com a mesma marcação do portal (render.js `card`). */
function listCard(p) {
  const url = `/materia/${p.id}/${postSlug(p)}`;
  const img = p.capaUrl
    ? `<div class="card__img"><img src="${escapeHtml(p.capaUrl)}" alt="${escapeHtml(plainText(p.titulo, 120))}" loading="lazy" decoding="async">${hasVideo(p) ? '<span class="play" aria-label="Vídeo"></span>' : ''}</div>` : '';
  return `<article class="card"><a href="${escapeHtml(url)}" data-link>${img}`
    + `<div class="card__body">${p.categoria ? `<span class="badge">${escapeHtml(p.categoria)}</span>` : ''}`
    + `<h3>${escapeHtml(plainText(p.titulo, 140))}</h3>`
    + (p.resumo ? `<p>${escapeHtml(plainText(p.resumo, 130))}</p>` : '')
    + `<span class="meta">${p.autorNome ? `${escapeHtml(p.autorNome)} · ` : ''}<time datetime="${escapeHtml(p.publicadoEm || '')}">${dateShort(p.publicadoEm)}</time></span>`
    + `</div></a></article>`;
}

const rankRow = (p, n) => `<li><a href="${escapeHtml(`/materia/${p.id}/${postSlug(p)}`)}" data-link><span class="rank">${n}</span><span>${escapeHtml(plainText(p.titulo, 140))}</span></a></li>`;

// ── Banners da home (paridade site↔app) ─────────────────────────────────────
// Mesma marcação e regras do cliente (public/portal/js/banners.js + api.js):
// o banner de plantão usa a PRIMEIRA notícia urgente/plantão entre as 12
// mais recentes (só toLowerCase, COM acento); o de evento de XP lê
// app_config/global (enabled, multiplier clamp 2..3, startsAt, endsAt).
// Duplicado aqui porque o Worker não importa o JS do portal.
const URGENT_CATEGORIES = ['urgente', 'plantão'];
export function findUrgentPost(posts) {
  const list = Array.isArray(posts) ? posts : [];
  return list.slice(0, 12).find((p) => {
    const c = String(p?.categoria ?? p?.category ?? '').toLowerCase();
    return URGENT_CATEGORIES.includes(c);
  }) || null;
}

function urgentBannerHtml(post) {
  if (!post) return '';
  const url = `/materia/${post.id}/${postSlug(post)}`;
  return `<a class="breaking-banner" href="${escapeHtml(url)}" data-link>`
    + `<span class="breaking-banner__bar" aria-hidden="true"></span>`
    + `<span class="breaking-banner__icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M3 11v2a1 1 0 0 0 1 1h2l3.2 3.8a1 1 0 0 0 1.6-.8V7a1 1 0 0 0-1.6-.8L6 10H4a1 1 0 0 0-1 1Zm14.5-.5a3.5 3.5 0 0 0-2-3.15v6.3a3.5 3.5 0 0 0 2-3.15Zm-2-6.1v2.1a5.5 5.5 0 0 1 0 11v2.1a7.5 7.5 0 0 0 0-15.2Z"/></svg></span>`
    + `<span class="breaking-banner__body"><span class="breaking-banner__label"><span class="breaking-banner__dot" aria-hidden="true"></span>PLANTÃO · URGENTE</span>`
    + `<span class="breaking-banner__title">${escapeHtml(plainText(post.titulo, 140))}</span></span>`
    + `<span class="breaking-banner__chev" aria-hidden="true">›</span></a>`;
}

const XP_WEEKDAYS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const xpTwo = (n) => String(n).padStart(2, '0');
function xpEventMs(v) {
  if (v == null) return null;
  if (v instanceof Date) return Number.isFinite(v.getTime()) ? v.getTime() : null;
  if (typeof v === 'number') return v;
  const t = Date.parse(String(v));
  return Number.isFinite(t) ? t : null;
}
/** Espelho de api.js xpEventConfig/xpEventStatus/xpEventUntilText. */
export function xpEventConfig(cfg = {}) {
  const raw = Number(cfg?.xpEventMultiplier);
  return {
    enabled: cfg?.xpEventEnabled === true,
    multiplier: Number.isFinite(raw) ? Math.min(3, Math.max(2, Math.trunc(raw))) : 2,
    startsAt: xpEventMs(cfg?.xpEventStartsAt),
    endsAt: xpEventMs(cfg?.xpEventEndsAt),
  };
}
export function isXpEventActive(cfg, nowMs = Date.now()) {
  const c = xpEventConfig(cfg);
  if (!c.enabled) return false;
  if (c.startsAt != null && nowMs < c.startsAt) return false;
  if (c.endsAt != null && nowMs >= c.endsAt) return false;
  return true;
}
function xpEventUntilText(cfg, nowMs) {
  const c = xpEventConfig(cfg);
  const end = c.endsAt != null ? new Date(c.endsAt) : null;
  if (!end) return 'por tempo limitado';
  if (end.getHours() === 0 && end.getMinutes() === 0) {
    const lastDay = new Date(end.getTime() - 60_000);
    return `até ${XP_WEEKDAYS[lastDay.getDay()]} à meia-noite`;
  }
  const n = new Date(nowMs);
  const today = new Date(n.getFullYear(), n.getMonth(), n.getDate());
  const endDay = new Date(end.getFullYear(), end.getMonth(), end.getDate());
  const diffDays = Math.round((endDay - today) / 86_400_000);
  const hour = `${xpTwo(end.getHours())}:${xpTwo(end.getMinutes())}`;
  if (diffDays === 0) return `até hoje às ${hour}`;
  if (diffDays === 1) return `até amanhã às ${hour}`;
  return `até ${XP_WEEKDAYS[end.getDay()]} às ${hour}`;
}
function xpEventBannerHtml(cfg, nowMs) {
  if (!isXpEventActive(cfg, nowMs)) return '';
  const c = xpEventConfig(cfg);
  const m = c.multiplier;
  const title = m === 2 ? 'XP EM DOBRO ATIVO!' : m === 3 ? 'XP EM TRIPLO ATIVO!' : `XP ${m}x ATIVO!`;
  return `<div class="xp-event-banner" role="status">`
    + `<span class="xp-event-banner__icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M13 2 4.5 13.5H11L9.5 22 19 10h-6.5L13 2Z"/></svg></span>`
    + `<span class="xp-event-banner__body"><strong class="xp-event-banner__title">${escapeHtml(title)}</strong>`
    + `<span class="xp-event-banner__sub">Leia, comente, compartilhe e fique online para ganhar ${m}x XP — ${escapeHtml(xpEventUntilText(cfg, nowMs))}</span></span></div>`;
}

/** Home: mesmas tags e JSON-LD do cliente (app.js `viewHome`) e a lista de
 *  notícias no <main>. O JavaScript do portal substitui o conteúdo ao
 *  carregar, como já faz com a matéria pré-renderizada. */
export function renderHomePage({ template, posts, mostRead = [], host, urgentPost = null, xpEvent = null, nowMs = Date.now() }) {
  const base = `https://${host}`;
  const title = `${SITE_NAME} — Notícias de Horizonte, Pacajus, Itaitinga, Chorozinho e Ceará`;
  const description = 'Notícias de Horizonte, Pacajus, Itaitinga, Chorozinho e Ceará.';
  const jsonld = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite', name: SITE_NAME, url: `${base}/`, inLanguage: 'pt-BR',
        potentialAction: { '@type': 'SearchAction', target: `${base}/busca?q={search_term_string}`, 'query-input': 'required name=search_term_string' },
      },
      { '@type': 'NewsMediaOrganization', name: SITE_NAME, url: `${base}/`, logo: { '@type': 'ImageObject', url: logoUrl(host) } },
    ],
  };
  const headTags = buildHead({ title, description, url: `${base}/`, image: logoUrl(host), robots: 'index,follow,max-image-preview:large', jsonld });
  const list = posts.length
    ? `<div class="list">${posts.map(listRow).join('')}</div>`
    : `<div class="empty"><h2>Ainda não há notícias publicadas</h2><p>Volte em instantes.</p></div>`;
  const rank = mostRead.length
    ? `<section class="block"><header class="sec-head"><h2>Mais acessadas</h2></header><ol class="rank-list">${mostRead.map((p, i) => rankRow(p, i + 1)).join('')}</ol></section>` : '';
  const banners = urgentBannerHtml(urgentPost || findUrgentPost(posts)) + xpEventBannerHtml(xpEvent, nowMs);
  const bodyHtml = `<div class="wrap">${banners}<h1 class="page-title">Últimas notícias</h1>${list}${rank}</div>`;
  return injectPage(template, { headTags, bodyHtml });
}

/** Categoria: mesmas tags e JSON-LD do cliente (app.js `viewCategory`) e a
 *  grade de notícias no <main>. Categoria existente sem notícias devolve 200
 *  com o estado vazio do portal; slug desconhecido nem chega aqui (404). */
export function renderCategoryPage({ template, name, slug, posts, host }) {
  const base = `https://${host}`;
  const url = `${base}/categoria/${slug}`;
  const jsonld = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Início', item: `${base}/` },
      { '@type': 'ListItem', position: 2, name, item: url },
    ],
  };
  const headTags = buildHead({ title: `${name} | ${SITE_NAME}`, description: `Últimas notícias de ${name} no ${SITE_NAME}.`, url, image: logoUrl(host), robots: 'index,follow,max-image-preview:large', jsonld });
  const grid = posts.length
    ? `<div class="grid grid--3">${posts.map(listCard).join('')}</div>`
    : `<div class="empty"><h2>Nenhuma notícia nesta categoria</h2><p>Veja as últimas notícias do portal.</p><a class="btn" href="/" data-link>Ir para o início</a></div>`;
  const bodyHtml = `<div class="wrap"><nav class="crumbs" aria-label="Você está em"><a href="/" data-link>Início</a><span>${escapeHtml(name)}</span></nav>`
    + `<h1 class="page-title">${escapeHtml(name)}</h1>${grid}</div>`;
  return injectPage(template, { headTags, bodyHtml });
}

// ── Feed JSON do portal (home, categorias, vídeos, mais lidas, banner) ───────
const FEED_FIELDS = ['titulo', 'resumo', 'categoria', 'capaUrl', 'capaLegenda', 'capaAspectRatio', 'videoUrl', 'publicadoEm', 'criadoEm', 'autorNome', 'patrocinado', 'patrocinador'];
const feedItem = (d) => ({
  id: d.id, titulo: d.titulo || '', resumo: d.resumo || '', categoria: typeof d.categoria === 'string' ? d.categoria : '',
  capaUrl: d.capaUrl || videoThumb(d.videoUrl) || '', capaLegenda: typeof d.capaLegenda === 'string' ? d.capaLegenda : '',
  capaAspectRatio: typeof d.capaAspectRatio === 'number' ? d.capaAspectRatio : null,
  videoUrl: d.videoUrl || '', publicadoEm: iso(d.publicadoEm) || iso(d.criadoEm), autorNome: d.autorNome || '',
  patrocinado: d.patrocinado === true, patrocinador: d.patrocinado === true ? String(d.patrocinador || '') : '',
});
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const TTL = { feed: 120, videos: 900, mais: 600, ad: 300, destaque: 120, anuncios: 300 };
export const AD_SLOTS = ['top', 'feed', 'side', 'article', 'footer'];

/** Só parâmetros conhecidos entram na chave do cache (ninguém contorna o cache com parâmetros inventados). */
export function parseFeedParams(url, categories = CATEGORIES) {
  const q = url.searchParams;
  const tipo = ['feed', 'videos', 'mais', 'ad', 'destaque', 'anuncios'].includes(q.get('tipo')) ? q.get('tipo') : 'feed';
  const out = { tipo };
  if (tipo === 'feed') {
    const cat = q.get('categoria') || '';
    if (cat) { if (!categories.some(([n]) => n === cat)) return null; out.categoria = cat; }
    out.limit = clamp(parseInt(q.get('limit'), 10) || 40, 1, 60);
    const b = q.get('before') ? new Date(q.get('before')) : null;
    if (b && !Number.isNaN(b.getTime())) { b.setMilliseconds(0); out.before = b.toISOString(); }
  }
  return out;
}
const feedKey = (p) => Object.keys(p).sort().map((k) => `${k}=${encodeURIComponent(p[k])}`).join('&');

async function buildFeed(fs, p) {
  if (p.tipo === 'feed') {
    const posts = await fs.queryRecent('noticias', {
      where: [['status', 'publicado'], ...(p.categoria ? [['categoria', p.categoria]] : [])],
      orderBy: 'publicadoEm', limit: p.limit, select: FEED_FIELDS, before: p.before ? new Date(p.before) : null,
    });
    return { posts: posts.map(feedItem) };
  }
  if (p.tipo === 'videos') {
    const posts = await fs.queryRecent('noticias', { where: [['status', 'publicado']], orderBy: 'publicadoEm', limit: 120, select: FEED_FIELDS });
    return { posts: posts.filter((d) => d.videoUrl).slice(0, 24).map(feedItem) };
  }
  if (p.tipo === 'mais') {
    const views = await fs.queryRecent('post_views', { orderBy: 'totalViews', limit: 10, select: ['totalViews'] });
    const docs = await Promise.all(views.map((v) => fs.get(`noticias/${v.id}`).catch(() => null)));
    return { posts: docs.filter((d) => d && d.status === 'publicado').slice(0, 6).map(feedItem) };
  }
  if (p.tipo === 'destaque') {
    // Notícias marcadas como destaque no painel do app (campo `destaque`). Só igualdades: não exige índice novo.
    const posts = await fs.queryRecent('noticias', { where: [['status', 'publicado'], ['destaque', true]], limit: 20, select: FEED_FIELDS });
    posts.sort((a, b) => (b.publicadoEm?.getTime?.() || 0) - (a.publicadoEm?.getTime?.() || 0));
    return { posts: posts.slice(0, 5).map(feedItem) };
  }
  if (p.tipo === 'anuncios') {
    // app_config/portal_ads: um mapa por espaço. Espaço ausente = não configurado (o portal usa o banner padrão);
    // espaço presente mas desligado/inválido = null (nada aparece).
    const cfg = (await fs.get('app_config/portal_ads')) || {};
    const slots = {};
    for (const id of AD_SLOTS) {
      const s = cfg[id];
      if (!s || typeof s !== 'object') continue;
      const okImg = /^https:\/\//i.test(s.imageUrl || ''), okLink = !s.linkUrl || /^https?:\/\//i.test(s.linkUrl);
      slots[id] = s.enabled === true && okImg && okLink
        ? { name: String(s.name || 'Anunciante'), image: s.imageUrl, link: s.linkUrl || '' } : null;
    }
    return { slots };
  }
  // ad: banner do parceiro (mesma regra do app: adsBarMode = 'partner')
  const cfg = (await fs.get('app_config/global')) || {};
  const ok = cfg.adsBarMode === 'partner' && /^https:\/\//i.test(cfg.adsPartnerImageUrl || '') && /^https?:\/\//i.test(cfg.adsPartnerLinkUrl || '');
  return { ad: ok ? { name: cfg.adsPartnerName || 'Parceiro', image: cfg.adsPartnerImageUrl, link: cfg.adsPartnerLinkUrl } : null };
}

// ── Ranking público Top 10 ─────────────────────────────────────────────────
// Só campos públicos de exibição — nunca uid, e-mail, stats internas ou
// dados de Premium. O pet equipado entra porque o app o exibe para todo
// mundo no ranking (PetInline) e não é dado de Premium nem de conta.
// O nome segue a mesma regra do app: displayName > username > "Usuário"
// (o portal aplica o fallback na hora de exibir).
const RANKING_LIMIT = 10;
const RANKING_TTL = 300; // segundos

/** Avatar Premium equipado projetado no ranking público: só quando a
 *  assinatura está ativa (tier pro/ultra e sem expiração ou expiração no
 *  futuro — mesma regra do app, que anula o equipado quando o Premium
 *  acaba). O portal valida a chave contra o catálogo; aqui só filtramos
 *  por tier/validade. A expiração pode vir como Date (camada fs do
 *  Worker), Timestamp {seconds} ou string ISO. */
const premiumExpiryMs = (v) => {
  if (v == null) return null;
  if (v instanceof Date) return v.getTime();
  if (typeof v === 'number') return v;
  if (typeof v?.seconds === 'number') return v.seconds * 1000;
  const t = Date.parse(v);
  return Number.isFinite(t) ? t : null;
};
function premiumAvatarKey(d, nowMs) {
  const tier = d?.premiumTier;
  if (tier !== 'pro' && tier !== 'ultra') return '';
  const exp = premiumExpiryMs(d?.premiumExpiresAt);
  if (exp != null && exp <= nowMs) return '';
  return typeof d?.equippedPremiumAvatarId === 'string' ? d.equippedPremiumAvatarId.trim() : '';
}

/** Projeta um doc `users_xp` para a linha pública do ranking. */
export function rankingItem(d, pos, nowMs = Date.now()) {
  return {
    pos,
    displayName: typeof d?.displayName === 'string' ? d.displayName.trim() : '',
    username: typeof d?.username === 'string' ? d.username.trim() : '',
    level: typeof d?.level === 'number' ? d.level : null,
    totalXp: typeof d?.totalXp === 'number' ? d.totalXp : 0,
    photoUrl: typeof d?.photoUrl === 'string' ? d.photoUrl : '',
    equippedPetId: typeof d?.equippedPetId === 'string' ? d.equippedPetId.trim() : '',
    equippedPremiumAvatarId: premiumAvatarKey(d, nowMs),
  };
}

async function buildRanking(fs) {
  const rows = await fs.queryRecent('users_xp', { orderBy: 'totalXp', limit: 120 });
  const ranking = rows.filter((d) => d.hiddenFromRanking !== true).slice(0, RANKING_LIMIT)
    .map((d, i) => rankingItem(d, i + 1));
  return { ranking };
}

// ── Handler ─────────────────────────────────────────────────────────────────
const defaultCache = () => (typeof caches !== 'undefined' ? caches.default : null);

export function createPortalHandler({ fs, env = {}, fetchOrigin = (req) => fetch(req), getCache = defaultCache, now = () => Date.now() }) {
  const host = env.PUBLIC_HOST || DEFAULT_HOST;

  // Categorias dinâmicas (coleção `categories`), com cache em memória de ~5 min.
  // Coleção vazia ou Firestore fora do ar = lista fixa (CATEGORIES).
  const CAT_CACHE_MS = 5 * 60 * 1000;
  let catCache = null, catCacheAt = 0;
  async function loadCategories() {
    if (catCache && now() - catCacheAt < CAT_CACHE_MS) return catCache;
    try {
      const list = normalizeCategories(await fs.list('categories', 100));
      catCache = list.length ? list : CATEGORIES;
    } catch (e) {
      console.error('categorias: falha ao listar, usando lista fixa', e);
      catCache = CATEGORIES;
    }
    catCacheAt = now();
    return catCache;
  }

  async function fromCache(request) {
    try { const c = getCache(); return c ? (await c.match(new Request(request.url, { method: 'GET' }))) || null : null; } catch { return null; }
  }
  async function toCache(request, response) {
    try { const c = getCache(); if (c) await c.put(new Request(request.url, { method: 'GET' }), response.clone()); } catch { /* cache é só otimização */ }
  }

  async function loadTemplate(request) {
    const res = await fetchOrigin(new Request(new URL('/index.html', request.url).href, { headers: { accept: 'text/html' } }));
    const type = res.headers.get('content-type') || '';
    if (!res.ok || !type.includes('text/html')) return { error: res };
    return { html: await res.text() };
  }

  return async function handlePortal(request, path) {
    const head = request.method === 'HEAD';
    const send = (body, status, headers) => new Response(head ? null : body, { status, headers });
    const htmlHeaders = (ttl) => ({
      'content-type': 'text/html; charset=utf-8',
      'cache-control': `public, max-age=60, s-maxage=${ttl}`,
      'content-security-policy': CSP_PORTAL,
      ...SECURITY_HEADERS,
    });

    // Feed JSON (cache no Cloudflare)
    if (path === '/portal-feed.json') {
      const params = parseFeedParams(new URL(request.url), await loadCategories());
      const jsonHeaders = (ttl) => ({ 'content-type': 'application/json; charset=utf-8', 'cache-control': `public, max-age=30, s-maxage=${ttl}` });
      if (!params) return send('{"error":"categoria_invalida"}', 400, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
      const keyReq = new Request(`${new URL(request.url).origin}/portal-feed.json?${feedKey(params)}`, { method: 'GET' });
      const hit = await fromCache(keyReq);
      if (hit) return head ? new Response(null, hit) : hit;
      let data;
      try { data = await buildFeed(fs, params); }
      catch (e) {
        console.error('feed: falha ao ler Firestore', e);
        return send('{"error":"indisponivel"}', 503, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'retry-after': '60' });
      }
      const body = JSON.stringify(data);
      const res = new Response(body, { status: 200, headers: jsonHeaders(TTL[params.tipo]) });
      await toCache(keyReq, res);
      return send(body, 200, res.headers);
    }

    // Ranking público Top 10 (cache no Cloudflare)
    if (path === '/portal-ranking.json') {
      const hit = await fromCache(request);
      if (hit) return head ? new Response(null, hit) : hit;
      let data;
      try { data = await buildRanking(fs); }
      catch (e) {
        console.error('ranking: falha ao ler Firestore', e);
        return send('{"error":"indisponivel"}', 503, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'retry-after': '60' });
      }
      const body = JSON.stringify(data);
      const res = new Response(body, { status: 200, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': `public, max-age=30, s-maxage=${RANKING_TTL}` } });
      await toCache(request, res);
      return send(body, 200, res.headers);
    }

    // Sitemaps
    if (path === '/sitemap.xml' || path === '/sitemap-news.xml') {
      const cached = await fromCache(request);
      if (cached) return head ? new Response(null, cached) : cached;
      const isNews = path === '/sitemap-news.xml';
      let posts;
      try {
        posts = await fs.queryRecent('noticias', {
          where: [['status', 'publicado']], orderBy: 'publicadoEm', limit: isNews ? 100 : 1000,
          select: ['titulo', 'publicadoEm', 'atualizadoEm'],
        });
      } catch (e) {
        console.error('sitemap: falha ao ler notícias', e);
        return send('Sitemap indisponível no momento.', 503, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'retry-after': '120' });
      }
      const xml = isNews ? renderNewsSitemap({ host, posts, nowMs: now() }) : renderSitemap({ host, posts, categories: await loadCategories() });
      const res = new Response(xml, { status: 200, headers: {
        'content-type': 'application/xml; charset=utf-8',
        'cache-control': `public, max-age=300, s-maxage=${isNews ? 300 : 900}`,
      } });
      await toCache(request, res);
      return send(xml, 200, res.headers);
    }

    // Home e categoria: pré-render com a lista de notícias no HTML
    // (mesmo padrão da matéria: template do Hosting + injeção + cache).
    // A raiz chega com path '' (index.js tira a barra final de '/').
    // Qualquer falha — Firestore, render, template — devolve o portal
    // normal: a home nunca depende só do Worker para abrir.
    if (path === '' || path === '/categoria' || path.startsWith('/categoria/')) {
      const cached = await fromCache(request);
      if (cached) return head ? new Response(null, cached) : cached;
      const tpl = await loadTemplate(request);
      if (tpl.error) return tpl.error; // Hosting fora do ar: devolve a resposta dele
      const notFound = async (title, description) => {
        const html = renderNotFoundPage({ template: tpl.html, host, title, description });
        const res = new Response(html, { status: 404, headers: htmlHeaders(CACHE_404) });
        await toCache(request, res);
        return send(html, 404, res.headers);
      };
      const rawFallback = () => send(tpl.html, 200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      try {
        if (path === '') {
          const [latest, mostRead, cfg] = await Promise.all([
            buildFeed(fs, { tipo: 'feed', limit: HOME_POSTS }),
            buildFeed(fs, { tipo: 'mais' }),
            // Evento de XP (banner da home): 1 leitura a mais, sem
            // endpoint novo — mesmo doc que o banner de parceiro já usa.
            fs.get('app_config/global').catch(() => null),
          ]);
          const html = renderHomePage({ template: tpl.html, posts: latest.posts, mostRead: mostRead.posts, host, urgentPost: findUrgentPost(latest.posts), xpEvent: cfg, nowMs: now() });
          const res = new Response(html, { status: 200, headers: htmlHeaders(CACHE_OK) });
          await toCache(request, res);
          return send(html, 200, res.headers);
        }
        // Categoria: slug desconhecido, ausente ou com segmento extra = 404
        // (o portal também mostra 404 nesses casos — ver app.js `route`).
        let slug = '';
        try { slug = decodeURIComponent(/^\/categoria\/([^/]+)$/.exec(path)?.[1] || ''); } catch { slug = ''; }
        const found = (await loadCategories()).find(([, s]) => s === slug);
        if (!found) return notFound('Categoria não encontrada | Horizonte News', 'Esta categoria não está disponível.');
        const [name] = found;
        const { posts } = await buildFeed(fs, { tipo: 'feed', categoria: name, limit: CATEGORY_POSTS });
        const html = renderCategoryPage({ template: tpl.html, name, slug, posts, host });
        const res = new Response(html, { status: 200, headers: htmlHeaders(CACHE_OK) });
        await toCache(request, res);
        return send(html, 200, res.headers);
      } catch (e) {
        console.error('portal: falha no pré-render de home/categoria', e);
        return rawFallback();
      }
    }

    // Matéria
    const m = /^\/materia\/([^/]+)(?:\/([^/]+))?$/.exec(path);
    if (!m) return null;
    let id = m[1];
    try { id = decodeURIComponent(id); } catch { /* id inválido cai na página 404 */ }

    const cached = await fromCache(request);
    if (cached) return head ? new Response(null, cached) : cached;

    const tpl = await loadTemplate(request);
    if (tpl.error) return tpl.error; // Hosting fora do ar: devolve a resposta dele

    const notFound = async () => {
      const html = renderNotFoundPage({ template: tpl.html, host });
      const res = new Response(html, { status: 404, headers: htmlHeaders(CACHE_404) });
      await toCache(request, res);
      return send(html, 404, res.headers);
    };

    if (!POST_ID.test(id)) return notFound();

    let post = null;
    try {
      post = await fs.get(`noticias/${id}`);
    } catch (e) {
      // Firestore indisponível: entrega o portal normal (o JavaScript carrega a matéria).
      console.error('portal: falha ao ler notícia', e);
      return send(tpl.html, 200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    }
    if (!post || post.status !== 'publicado') return notFound();

    const slug = postSlug(post);
    if (m[2] !== slug) {
      return new Response(null, { status: 301, headers: { location: `/materia/${id}/${slug}`, 'cache-control': 'public, max-age=300' } });
    }
    const html = renderPostPage({ template: tpl.html, post, id, host, categories: await loadCategories() });
    const res = new Response(html, { status: 200, headers: htmlHeaders(CACHE_OK) });
    await toCache(request, res);
    return send(html, 200, res.headers);
  };
}