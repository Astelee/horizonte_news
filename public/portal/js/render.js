// Funções de montagem de HTML: cards, seções, conteúdo da matéria (sanitizado).
import { CONFIG, categoryByName } from './config.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ── Texto, datas e URLs ─────────────────────────────────────────────────────
export function slugify(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70).replace(/-+$/, '');
}
export const postPath = (p) => `/materia/${p.id}/${slugify(p.title) || 'noticia'}`;
export const postUrl = (p) => CONFIG.siteUrl + postPath(p);
export const categoryPath = (name) => {
  const c = categoryByName(name);
  return c ? `/categoria/${c.slug}` : '';
};
export const plain = (html, max = 200) => {
  const t = String(html || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  return t.length > max ? t.slice(0, max - 1).trimEnd() + '…' : t;
};

const TZ = 'America/Fortaleza';
export function fmtFull(iso) {
  if (!iso) return '';
  return new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long', year: 'numeric',
    hour: '2-digit', minute: '2-digit', timeZone: TZ }).format(new Date(iso)).replace(',', ' às');
}
/** Data de fallback do app: dd/mm/aaaa<sep>hh:mm (fuso de Fortaleza). */
function fmtDateTimeShort(d, sep) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: TZ }).formatToParts(d).map((x) => [x.type, x.value]));
  return `${parts.day}/${parts.month}/${parts.year}${sep}${parts.hour}:${parts.minute}`;
}
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
/** Tempo relativo dos cards — igual ao app (RelativeTimeText): Agora, Há alguns segundos,
 *  Há N minutos/horas/dias (até 6 dias) e, depois, dd/mm/aaaa • hh:mm. */
export function fmtShort(iso, nowMs = Date.now()) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const sec = Math.floor((nowMs - d.getTime()) / 1000);
  if (sec < 5) return 'Agora';
  if (sec < 60) return 'Há alguns segundos';
  const min = Math.floor(sec / 60);
  if (min < 60) return `Há ${plural(min, 'minuto', 'minutos')}`;
  const h = Math.floor(min / 60);
  if (h < 24) return `Há ${plural(h, 'hora', 'horas')}`;
  const days = Math.floor(h / 24);
  if (days < 7) return `Há ${plural(days, 'dia', 'dias')}`;
  return fmtDateTimeShort(d, ' • ');
}
/** Tempo relativo da matéria — igual ao app (DateFormatter.formatTimeAgo da tela da matéria). */
export function fmtAgo(iso, nowMs = Date.now()) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const sec = Math.floor((nowMs - d.getTime()) / 1000);
  if (sec < 60) return 'Agora';
  const min = Math.floor(sec / 60);
  if (min < 60) return `Há ${plural(min, 'minuto', 'minutos')}`;
  const h = Math.floor(min / 60);
  if (h < 24) return `Há ${plural(h, 'hora', 'horas')}`;
  const days = Math.floor(h / 24);
  if (days < 7) return `Há ${plural(days, 'dia', 'dias')}`;
  return fmtDateTimeShort(d, ' · ');
}
/** 1200 -> 1.2K, 2500000 -> 2.5M (igual ao _formatCount do app). */
export function formatCount(n) {
  n = Number(n) || 0;
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return String(n);
}

// ── Imagens (Cloudinary: WebP/AVIF automático e tamanho sob medida) ─────────
const UP = '/image/upload/';
const VTHUMB = /\/video\/upload\/(so_\d+)\//; // quadro de vídeo do Cloudinary
export function imgUrl(url, w) {
  if (!url) return '';
  if (url.startsWith('//')) url = 'https:' + url;
  if (VTHUMB.test(url)) return url.replace(VTHUMB, `/video/upload/$1,c_limit,w_${w},q_auto/`);
  if (url.includes('res.cloudinary.com') && url.includes(UP) && /^v\d+\//.test(url.split(UP)[1] || '')) {
    return url.replace(UP, `${UP}f_auto,q_auto,c_limit,w_${w}/`);
  }
  return url;
}
const isCdn = (u) => u.includes('res.cloudinary.com') && (u.includes(UP) || VTHUMB.test(u));

// Economia de dados (Configurações — 'hn:data_saver'): imagens menores.
// Lido a cada chamada para respeitar a preferência sem recarregar a página.
const dataSaverOn = () => { try { return localStorage.getItem('hn:data_saver') === '1'; } catch { return false; } };

export function picture(url, alt, { w = 800, sizes = '100vw', eager = false, ratio } = {}) {
  if (!url) return `<div class="ph" role="img" aria-label="${esc(alt)}"><img src="${CONFIG.logo}" alt="" width="64" height="64"></div>`;
  const width = dataSaverOn() ? Math.min(w, 400) : w;
  const srcset = isCdn(url) ? (dataSaverOn() ? [400] : [400, 800, 1200]).map((n) => `${imgUrl(url, n)} ${n}w`).join(', ') : '';
  const style = ratio ? ` style="aspect-ratio:${ratio}"` : '';
  return `<img src="${esc(imgUrl(url, width))}"${srcset ? ` srcset="${esc(srcset)}" sizes="${sizes}"` : ''} alt="${esc(alt)}"`
    + ` ${eager ? 'fetchpriority="high" loading="eager"' : 'loading="lazy"'} decoding="async"${style}>`;
}

/** Figura da capa da matéria, com a legenda em <figcaption> quando houver
 *  (campo `caption`, do `capaLegenda` do doc). Sem capa, vazio. */
export function coverFigure(p) {
  if (!p.cover) return '';
  const ratio = p.coverRatio ? Math.min(Math.max(p.coverRatio, 0.8), 2) : '';
  return `<figure class="cover">${picture(p.cover, p.title, { w: 1200, sizes: '(min-width:1024px) 760px, 100vw', eager: true, ratio })}`
    + `${p.caption ? `<figcaption>${esc(p.caption)}</figcaption>` : ''}</figure>`;
}

// ── Anúncios (só aparecem se houver parceiro ativo) ─────────────────────────
export function adHtml(ad, slot) {
  if (!ad) return '';
  return `<aside class="ad ad--${slot}" aria-label="Publicidade"><span class="ad__tag">Publicidade</span>`
    + `<a href="${esc(ad.link)}" target="_blank" rel="sponsored noopener noreferrer">`
    + `<img src="${esc(imgUrl(ad.image, 1000))}" alt="${esc(ad.name)}" loading="lazy" decoding="async"></a></aside>`;
}

// ── Componentes ─────────────────────────────────────────────────────────────
const badge = (cat) => cat ? `<span class="badge">${esc(cat)}</span>` : '';
const meta = (p) => `<span class="meta">${p.author ? esc(p.author) + ' · ' : ''}<time datetime="${esc(p.publishedAt)}">${fmtShort(p.publishedAt)}</time></span>`;

export function heroSlide(p, i) {
  return `<article class="slide" aria-roledescription="slide" aria-label="${i + 1}">
    <a href="${postPath(p)}" data-link class="slide__link">
      ${picture(p.cover, p.title, { w: 1200, sizes: '(min-width:1024px) 66vw, 100vw', eager: i === 0 })}
      ${p.video ? '<span class="play play--hero" aria-label="Vídeo"></span>' : ''}
      <div class="slide__body">${badge(p.category)}<h2>${esc(p.title)}</h2>${meta(p)}</div>
    </a></article>`;
}
export function card(p, { eager = false } = {}) {
  return `<article class="card"><a href="${postPath(p)}" data-link>
    <div class="card__img">${picture(p.cover, p.title, { w: 600, sizes: '(min-width:1024px) 22vw, (min-width:640px) 45vw, 100vw', eager })}${p.video ? '<span class="play" aria-label="Vídeo"></span>' : ''}</div>
    <div class="card__body">${badge(p.category)}<h3>${esc(p.title)}</h3>${p.summary ? `<p>${esc(plain(p.summary, 130))}</p>` : ''}${meta(p)}</div></a></article>`;
}
export function row(p) {
  return `<article class="row"><a href="${postPath(p)}" data-link>
    <div class="row__img">${picture(p.cover, p.title, { w: 400, sizes: '(min-width:640px) 220px, 112px' })}${p.video ? '<span class="play play--sm" aria-label="Vídeo"></span>' : ''}</div>
    <div class="row__body">${badge(p.category)}<h3>${esc(p.title)}</h3>${meta(p)}</div></a></article>`;
}
export function rankItem(p, n) {
  return `<li><a href="${postPath(p)}" data-link><span class="rank">${n}</span><span>${esc(p.title)}</span></a></li>`;
}
export function sectionHead(title, href) {
  return `<header class="sec-head"><h2>${esc(title)}</h2>${href ? `<a href="${href}" data-link>Ver mais</a>` : ''}</header>`;
}
export function skeletonList(n = 4) {
  return Array.from({ length: n }, () => '<div class="skel skel--row" aria-hidden="true"></div>').join('');
}

export function emptyState(title, text, action = '') {
  return `<div class="empty"><h2>${esc(title)}</h2><p>${esc(text)}</p>${action}</div>`;
}

// ── Conteúdo da matéria ─────────────────────────────────────────────────────
// Mesma regra do app (PlainTextHtmlConverter): texto puro vira parágrafos; HTML de página passa direto.
const STRUCTURAL = /<\s*(p|div|h[1-6]|ul|ol|li|blockquote|img|a|table|section|article)\b/i;
const TOOLBAR = /<(\/?)(b|strong|mark|br)\s*\/?>/gi;
const escText = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function ensureHtml(content) {
  const t = String(content || '').trim();
  if (!t) return '';
  if (STRUCTURAL.test(t)) return t;
  return t.split(/\n\s*\n+/).map((b) => b.trim()).filter(Boolean).map((b) => {
    let out = '', last = 0, m;
    TOOLBAR.lastIndex = 0;
    while ((m = TOOLBAR.exec(b))) { out += escText(b.slice(last, m.index)) + m[0]; last = m.index + m[0].length; }
    out += escText(b.slice(last));
    return `<p>${out.replace(/\n/g, '<br>')}</p>`;
  }).join('');
}

const ALLOWED = new Set(['P', 'BR', 'STRONG', 'B', 'EM', 'I', 'U', 'MARK', 'A', 'UL', 'OL', 'LI', 'H2', 'H3', 'H4',
  'BLOCKQUOTE', 'IMG', 'FIGURE', 'FIGCAPTION', 'DIV', 'SPAN', 'HR', 'IFRAME', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD']);
const DROP = new Set(['SCRIPT', 'STYLE', 'OBJECT', 'EMBED', 'FORM', 'INPUT', 'BUTTON', 'SVG', 'LINK', 'META',
  'TEXTAREA', 'SELECT', 'NOSCRIPT', 'TEMPLATE', 'VIDEO', 'AUDIO', 'CANVAS', 'BASE']);
const YT = /^https:\/\/(www\.)?(youtube\.com|youtube-nocookie\.com)\/embed\//i;

function clean(parent, doc) {
  for (const node of [...parent.childNodes]) {
    if (node.nodeType === 3) continue;
    if (node.nodeType !== 1) { node.remove(); continue; }
    const tag = node.tagName;
    if (DROP.has(tag)) { node.remove(); continue; }
    if (tag === 'H1') {
      const h = doc.createElement('h2');
      h.append(...node.childNodes); node.replaceWith(h); clean(h, doc); continue;
    }
    if (!ALLOWED.has(tag)) { clean(node, doc); node.replaceWith(...node.childNodes); continue; }
    const a = (n) => node.getAttribute(n);
    const href = a('href'), src = a('src'), alt = a('alt');
    for (const at of [...node.attributes]) node.removeAttribute(at.name);
    if (tag === 'A') {
      if (!/^(https?:|mailto:|tel:)/i.test(href || '')) { clean(node, doc); node.replaceWith(...node.childNodes); continue; }
      node.setAttribute('href', href);
      node.setAttribute('target', '_blank');
      node.setAttribute('rel', 'noopener noreferrer nofollow');
    } else if (tag === 'IMG') {
      const s = (src || '').startsWith('//') ? 'https:' + src : src || '';
      if (!/^https:\/\//i.test(s)) { node.remove(); continue; }
      node.setAttribute('src', imgUrl(s, 1000));
      node.setAttribute('alt', alt || '');
      node.setAttribute('loading', 'lazy');
      node.setAttribute('decoding', 'async');
    } else if (tag === 'IFRAME') {
      if (!YT.test(src || '')) { node.remove(); continue; }
      node.setAttribute('src', src);
      node.setAttribute('title', 'Vídeo');
      node.setAttribute('loading', 'lazy');
      node.setAttribute('allowfullscreen', '');
      node.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    }
    clean(node, doc);
  }
}

/** HTML seguro da matéria; `inlineAd` entra depois do 3º parágrafo (se houver). */
export function renderContent(content, inlineAd = '') {
  const doc = new DOMParser().parseFromString(`<body>${ensureHtml(content)}</body>`, 'text/html');
  clean(doc.body, doc);
  if (inlineAd) {
    const paras = [...doc.body.children].filter((e) => e.tagName === 'P');
    const at = paras[2];
    if (at) at.insertAdjacentHTML('afterend', inlineAd);
  }
  return doc.body.innerHTML;
}