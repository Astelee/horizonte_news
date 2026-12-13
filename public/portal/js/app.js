// Roteador e telas do portal (SPA leve, sem bibliotecas).
import { CONFIG, categoryBySlug, getCategories, setCategories } from './config.js';
import { fetchFeed, fetchPost, fetchPostStats, searchPosts, fetchMostRead, fetchAd, fetchVideos, fetchCategories, fetchAppConfig, xpEventNextChange } from './api.js';
import { findUrgentPost, urgentBannerHtml, xpEventBannerHtml } from './banners.js';
import { esc, imgUrl, postUrl, postPath, categoryPath, fmtAgo, formatCount, picture, coverFigure, adHtml, heroSlide, card, row, rankItem,
  sectionHead, skeletonList, emptyState, renderContent, plain } from './render.js';
import { renderBlocks, mountBlocks } from './blocks.js';
import { PAGES } from './pages.js';
import { legalPageHtml, initLegalPage } from './legal.js';
import { loadMore, nextPage } from './paging.js';
import { awardRead, awardShare } from './xp.js';
import { startOnlineHeartbeat } from './online.js';
import { recordViewOnce, recordVisitOnce } from './views.js';
import { hasSessionHint } from './firebase.js';

const $app = document.getElementById('app');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
let navId = 0, carouselTimer = null;

// ── SEO / metadados ─────────────────────────────────────────────────────────
function setTag(sel, attr, val, create) {
  let el = document.head.querySelector(sel);
  if (!el && create) { el = create(); document.head.appendChild(el); }
  if (el) el.setAttribute(attr, val);
}
function setMeta({ title, description, image, path, type = 'website', robots = 'index,follow,max-image-preview:large', jsonld, publishedAt }) {
  const full = title ? `${title} | ${CONFIG.siteName}` : `${CONFIG.siteName} — ${CONFIG.tagline}`;
  const url = CONFIG.siteUrl + (path === '/' ? '/' : path || location.pathname);
  const img = image || CONFIG.siteUrl + CONFIG.logo;
  const desc = description || CONFIG.tagline;
  document.title = full;
  const mk = (name, prop) => () => { const m = document.createElement('meta'); m.setAttribute(prop ? 'property' : 'name', name); return m; };
  setTag('meta[name="description"]', 'content', desc);
  setTag('meta[name="robots"]', 'content', robots);
  setTag('link[rel="canonical"]', 'href', url);
  for (const [k, v] of [['og:title', full], ['og:description', desc], ['og:image', img], ['og:url', url], ['og:type', type]]) {
    setTag(`meta[property="${k}"]`, 'content', v, mk(k, true));
  }
  for (const [k, v] of [['twitter:title', full], ['twitter:description', desc], ['twitter:image', img]]) {
    setTag(`meta[name="${k}"]`, 'content', v, mk(k));
  }
  document.head.querySelectorAll('meta[property^="article:"]').forEach((m) => m.remove());
  if (publishedAt) {
    const m = document.createElement('meta'); m.setAttribute('property', 'article:published_time'); m.setAttribute('content', publishedAt);
    document.head.appendChild(m);
  }
  let s = document.getElementById('jsonld');
  if (s) s.remove();
  if (jsonld) {
    s = document.createElement('script'); s.type = 'application/ld+json'; s.id = 'jsonld';
    s.textContent = JSON.stringify(jsonld).replace(/</g, '\\u003c');
    document.head.appendChild(s);
  }
}

function breadcrumbLd(items) {
  return { '@type': 'BreadcrumbList', itemListElement: items.map((it, i) => ({
    '@type': 'ListItem', position: i + 1, name: it.name, item: CONFIG.siteUrl + it.path })) };
}

// ── Analytics (só carrega se `analyticsId` estiver configurado) ─────────────
function initAnalytics() {
  const id = CONFIG.analyticsId;
  if (!id || !/^G-[A-Z0-9]+$/.test(id)) return;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () { window.dataLayer.push(arguments); };
  window.gtag('js', new Date());
  window.gtag('config', id, { send_page_view: false });
  const s = document.createElement('script'); s.async = true;
  s.src = `https://www.googletagmanager.com/gtag/js?id=${id}`;
  document.head.appendChild(s);
}
const track = () => window.gtag && window.gtag('event', 'page_view', { page_path: location.pathname, page_title: document.title });

// ── Utilidades de UI ────────────────────────────────────────────────────────
const stopCarousel = () => { clearInterval(carouselTimer); carouselTimer = null; };
const errorState = (retry = true) => emptyState('Não foi possível carregar as notícias',
  'Verifique sua conexão e tente novamente.', retry ? '<button class="btn" data-retry>Tentar novamente</button>' : '');
const catChips = () => `<div class="chips">${getCategories().map((c) => `<a href="/categoria/${c.slug}" data-link>${esc(c.name)}</a>`).join('')}</div>`;

function sidebar(mostRead, ad) {
  const rank = mostRead.length
    ? `<section class="panel"><h3>Mais acessadas</h3><ol class="rank-list">${mostRead.map((p, i) => rankItem(p, i + 1)).join('')}</ol></section>` : '';
  return `<aside class="side">${rank}${adHtml(ad, 'side')}<section class="panel"><h3>Categorias</h3>${catChips()}</section></aside>`;
}

function setupCarousel(root) {
  const track = root.querySelector('.carousel__track');
  if (!track) return;
  const slides = track.children, dots = root.querySelectorAll('.dots button');
  const go = (i) => track.scrollTo({ left: track.clientWidth * i, behavior: reduceMotion.matches ? 'auto' : 'smooth' });
  const idx = () => Math.round(track.scrollLeft / track.clientWidth);
  track.addEventListener('scroll', () => dots.forEach((d, i) => d.setAttribute('aria-current', i === idx() ? 'true' : 'false')), { passive: true });
  dots.forEach((d, i) => d.addEventListener('click', () => go(i)));
  root.querySelector('.prev')?.addEventListener('click', () => go((idx() - 1 + slides.length) % slides.length));
  root.querySelector('.next')?.addEventListener('click', () => go((idx() + 1) % slides.length));
  // Reprodução automática do carrossel, conforme a preferência do usuário
  // (Configurações — igual ao app: 'always' | 'wifi' | 'never', padrão
  // 'wifi'; sem a API de conexão, trata como Wi-Fi).
  if (!reduceMotion.matches && slides.length > 1) {
    const pref = (() => { try { return localStorage.getItem('hn:autoplay') || 'wifi'; } catch { return 'wifi'; } })();
    const wifiOk = () => { const c = navigator.connection; if (!c || !c.type) return true; return c.type === 'wifi'; };
    const autoplayOk = pref === 'always' || (pref === 'wifi' && wifiOk());
    if (!autoplayOk) return;
    const start = () => { stopCarousel(); carouselTimer = setInterval(() => go((idx() + 1) % slides.length), 6000); };
    root.addEventListener('pointerenter', stopCarousel);
    root.addEventListener('focusin', stopCarousel);
    root.addEventListener('pointerleave', start);
    start();
  }
}

// ── Telas ───────────────────────────────────────────────────────────────────
async function viewHome(id) {
  $app.innerHTML = `<div class="wrap"><div class="skel skel--hero" aria-hidden="true"></div>${skeletonList(5)}</div>`;
  setMeta({ title: '', path: '/', jsonld: { '@context': 'https://schema.org', '@graph': [
    { '@type': 'WebSite', name: CONFIG.siteName, url: CONFIG.siteUrl + '/', inLanguage: 'pt-BR',
      potentialAction: { '@type': 'SearchAction', target: `${CONFIG.siteUrl}/busca?q={search_term_string}`, 'query-input': 'required name=search_term_string' } },
    { '@type': 'NewsMediaOrganization', name: CONFIG.siteName, url: CONFIG.siteUrl + '/', logo: { '@type': 'ImageObject', url: CONFIG.siteUrl + CONFIG.logo } }] } });
  // Um item a mais que a página inicial: sem ele, não dá para saber se há
  // mais notícias — e o botão "Carregar mais" apareceria para um clique vazio
  // quando o total fosse exatamente o tamanho da página (bug B1).
  const [feedR, readR, adR, cfgR] = await Promise.allSettled([fetchFeed({ limit: CONFIG.feedSize + 1 }), fetchMostRead(6), fetchAd(), fetchAppConfig()]);
  if (id !== navId) return;
  if (feedR.status === 'rejected') { $app.innerHTML = `<div class="wrap">${errorState()}</div>`; return; }
  const feedAll = feedR.value, mostRead = readR.value || [], ad = adR.value || null;
  const appCfg = cfgR.status === 'fulfilled' ? cfgR.value : {};
  if (!feedAll.length) { $app.innerHTML = `<div class="wrap">${emptyState('Ainda não há notícias publicadas', 'Volte em instantes.')}</div>`; return; }
  const hasMore = feedAll.length > CONFIG.feedSize;
  const feed = feedAll.slice(0, CONFIG.feedSize);

  // Banners da home (paridade com o app): o de plantão usa a PRIMEIRA
  // notícia urgente/plantão entre as 12 mais recentes do feed (não por
  // consulta de categoria — não há índice composto); o de evento de XP
  // lê app_config/global, que o fetchAppConfig já traz. Os dois somem
  // quando não há dado — sem eles, a home fica igual a antes.
  const urgent = findUrgentPost(feedAll);
  const bannersHtml = urgentBannerHtml(urgent) + xpEventBannerHtml(appCfg);
  // Reavalia o banner de XP exatamente na próxima fronteira (início/fim
  // do evento) +300 ms, como o timer do app — sem depender de nova
  // navegação. O cleanup do roteador cancela o timer ao trocar de tela.
  const nextChange = xpEventNextChange(appCfg);
  if (nextChange != null) {
    const delay = Math.max(0, nextChange - Date.now()) + 300;
    const t = setTimeout(() => { if (id === navId) route(); }, delay);
    cleanup.push(() => clearTimeout(t));
  }

  // Igual ao app (home_screen.dart): os 3 primeiros são os destaques do
  // carrossel e TODO o resto vai em "Últimas notícias", na ordem do feed.
  // Antes eram 5 slides + 3 linhas laterais + lista a partir da nona, e as
  // notícias 4 a 8 ficavam fora da lista (a ordem não batia com a do app).
  const hero = feed.slice(0, 3), rest = feed.slice(3);
  const heroHtml = `<section class="hero" aria-label="Destaques">
    <div class="carousel" role="region" aria-roledescription="carrossel" aria-label="Notícias em destaque">
      <div class="carousel__track" tabindex="0">${hero.map(heroSlide).join('')}</div>
      ${hero.length > 1 ? `<button class="nav prev" aria-label="Anterior">‹</button><button class="nav next" aria-label="Próxima">›</button>
      <div class="dots">${hero.map((_, i) => `<button aria-label="Ir para ${i + 1}" aria-current="${i === 0}"></button>`).join('')}</div>` : ''}
    </div></section>`;

  const latest = rest.slice(0, 6).map(row).join('') + adHtml(ad, 'feed') + rest.slice(6).map(row).join('');
  const groups = getCategories().map((c) => ({ c, items: feed.filter((p) => p.category === c.name).slice(0, 4) }))
    .filter((g) => g.items.length >= 2).slice(0, 4);
  const sections = groups.map((g) => `<section class="block">${sectionHead(g.c.name, `/categoria/${g.c.slug}`)}<div class="grid">${g.items.map((p) => card(p)).join('')}</div></section>`).join('');
  const videos = feed.filter((p) => p.video).slice(0, 4);
  const videoHtml = videos.length ? `<section class="block">${sectionHead('Vídeos', '/videos')}<div class="grid">${videos.map((p) => card(p)).join('')}</div></section>` : '';

  $app.innerHTML = `<div class="wrap">${adHtml(ad, 'top')}${bannersHtml}${heroHtml}
    <div class="layout"><div class="main">
      ${rest.length ? `<section class="block">${sectionHead('Últimas notícias')}<div class="list" id="latest">${latest}</div>
        ${hasMore ? '<button class="btn btn--ghost more" id="more">Carregar mais</button>' : ''}</section>` : ''}
      ${sections}${videoHtml}</div>${sidebar(mostRead, ad)}</div></div>`;
  setupCarousel($app);
  const more = document.getElementById('more');
  if (more) {
    let cursor = feed[feed.length - 1].publishedAt;
    loadMore(more, document.getElementById('latest'), async (limit) => {
      const items = await fetchFeed({ before: cursor, limit });
      // O cursor avança até o último item exibido — o item extra (peek) volta
      // a ser buscado na próxima página, sem pular nem duplicar.
      const { page } = nextPage(items);
      if (page.length) cursor = page[page.length - 1].publishedAt;
      return items;
    }, row);
  }
}

async function viewCategory(id, cat) {
  const path = `/categoria/${cat.slug}`;
  setMeta({ title: cat.name, description: `Últimas notícias de ${cat.name} no ${CONFIG.siteName}.`, path,
    jsonld: { '@context': 'https://schema.org', ...breadcrumbLd([{ name: 'Início', path: '/' }, { name: cat.name, path }]) } });
  $app.innerHTML = `<div class="wrap"><h1 class="page-title">${esc(cat.name)}</h1>${skeletonList(5)}</div>`;
  // Um item a mais que a página (mesmo motivo do bug B1 na home).
  const [r, adR] = await Promise.allSettled([fetchFeed({ category: cat.name, limit: CONFIG.pageSize + 1 }), fetchAd()]);
  if (id !== navId) return;
  if (r.status === 'rejected') { $app.innerHTML = `<div class="wrap">${errorState()}</div>`; return; }
  const all = r.value, ad = adR.value || null;
  if (!all.length) { $app.innerHTML = `<div class="wrap"><h1 class="page-title">${esc(cat.name)}</h1>${emptyState('Nenhuma notícia nesta categoria', 'Veja as últimas notícias do portal.', '<a class="btn" href="/" data-link>Ir para o início</a>')}</div>`; return; }
  const hasMore = all.length > CONFIG.pageSize;
  const items = all.slice(0, CONFIG.pageSize);
  $app.innerHTML = `<div class="wrap">${adHtml(ad, 'top')}<nav class="crumbs" aria-label="Você está em"><a href="/" data-link>Início</a><span>${esc(cat.name)}</span></nav>
    <h1 class="page-title">${esc(cat.name)}</h1>
    <div class="grid grid--3" id="catlist">${items.map((p, i) => card(p, { eager: i < 2 })).join('')}</div>
    ${hasMore ? '<button class="btn btn--ghost more" id="more">Carregar mais</button>' : ''}</div>`;
  const more = document.getElementById('more');
  if (more) {
    let cursor = items[items.length - 1].publishedAt;
    loadMore(more, document.getElementById('catlist'), async (limit) => {
      const next = await fetchFeed({ category: cat.name, before: cursor, limit });
      const { page } = nextPage(next);
      if (page.length) cursor = page[page.length - 1].publishedAt;
      return next;
    }, (p) => card(p));
  }
}

async function viewVideos(id) {
  const path = '/videos';
  setMeta({ title: 'Vídeos', description: `Assista aos vídeos do ${CONFIG.siteName}: reportagens e matérias em vídeo de Horizonte, Pacajus e Ceará.`, path,
    jsonld: { '@context': 'https://schema.org', ...breadcrumbLd([{ name: 'Início', path: '/' }, { name: 'Vídeos', path }]) } });
  $app.innerHTML = `<div class="wrap"><h1 class="page-title">Vídeos</h1>${skeletonList(5)}</div>`;
  const [r, adR] = await Promise.allSettled([fetchVideos(), fetchAd()]);
  if (id !== navId) return;
  if (r.status === 'rejected') { $app.innerHTML = `<div class="wrap">${errorState()}</div>`; return; }
  const items = r.value, ad = adR.value || null;
  if (!items.length) { $app.innerHTML = `<div class="wrap"><h1 class="page-title">Vídeos</h1>${emptyState('Nenhum vídeo publicado', 'Veja as últimas notícias do portal.', '<a class="btn" href="/" data-link>Ir para o início</a>')}</div>`; return; }
  $app.innerHTML = `<div class="wrap">${adHtml(ad, 'top')}<nav class="crumbs" aria-label="Você está em"><a href="/" data-link>Início</a><span>Vídeos</span></nav>
    <h1 class="page-title">Vídeos</h1>
    <div class="grid grid--3">${items.map((p, i) => card(p, { eager: i < 2 })).join('')}</div></div>`;
}

async function viewPets(id) {
  const path = '/pets';
  setMeta({ title: 'Pets', description: `Seus pets do ${CONFIG.siteName}: acompanhe seu companheiro luminoso e desbloqueie novos pets conforme sobe de nível.`, path,
    jsonld: { '@context': 'https://schema.org', ...breadcrumbLd([{ name: 'Início', path: '/' }, { name: 'Pets', path }]) } });
  $app.innerHTML = `<div class="wrap"><nav class="crumbs" aria-label="Você está em"><a href="/" data-link>Início</a><span>Pets</span></nav>
    <h1 class="page-title">Pets</h1>${skeletonList(5)}</div>`;
  // Fora de AUTH_ROUTES de propósito: a página mesma trata o deslogado
  // (convite para entrar) e nunca quebra sem sessão.
  const { mountPetsPage } = await import('./pets.js');
  if (id !== navId) return;
  await mountPetsPage(hostFor(id));
}

// ── Telas da Etapa 5 (paridade site↔app) ────────────────────────────────────
// Mesmo padrão do viewPets: import tardio, a página trata o deslogado e o
// cleanup do roteador desmonta os listeners ao trocar de tela.
async function viewNotifications(id) {
  setMeta({ title: 'Notificações', description: `Suas notificações do ${CONFIG.siteName}: respostas e curtidas nos seus comentários.`, path: '/notificacoes', robots: 'noindex,follow' });
  $app.innerHTML = `<div class="wrap narrow"><h1 class="page-title">Notificações</h1>${skeletonList(4)}</div>`;
  const { mountNotificationsPage } = await import('./notifications.js');
  if (id !== navId) return;
  cleanup.push(mountNotificationsPage($app));
}

async function viewFavorites(id) {
  setMeta({ title: 'Notícias Salvas', description: `Suas notícias salvas no ${CONFIG.siteName}.`, path: '/favoritos' });
  $app.innerHTML = `<div class="wrap narrow"><h1 class="page-title">Notícias Salvas</h1>${skeletonList(4)}</div>`;
  const { mountFavoritesPage } = await import('./favorites.js');
  if (id !== navId) return;
  cleanup.push(mountFavoritesPage($app));
}

async function viewCheckin(id) {
  const { mountCheckinPage } = await import('./checkin.js');
  if (id !== navId) return;
  await mountCheckinPage(hostFor(id));
}

async function viewPremium(id) {
  const { mountPremiumPage } = await import('./premium.js');
  if (id !== navId) return;
  await mountPremiumPage(hostFor(id));
}

async function viewPremiumAvatars(id) {
  const { mountPremiumAvatarsPage } = await import('./premium-avatars.js');
  if (id !== navId) return;
  cleanup.push(await mountPremiumAvatarsPage(hostFor(id)));
}

async function viewSubscription(id) {
  const { mountSubscriptionPage } = await import('./premium.js');
  if (id !== navId) return;
  await mountSubscriptionPage(hostFor(id));
}

async function viewSettings(id) {
  const { mountSettingsPage } = await import('./settings.js');
  if (id !== navId) return;
  cleanup.push(mountSettingsPage(hostFor(id)));
}

async function viewMostRead(id) {
  const { mountMostReadPage } = await import('./mostread.js');
  if (id !== navId) return;
  cleanup.push(mountMostReadPage(hostFor(id)));
}

async function viewSearch(id) {
  const q = (new URLSearchParams(location.search).get('q') || '').trim().slice(0, 80);
  setMeta({ title: q ? `Busca: ${q}` : 'Busca', path: '/busca', robots: 'noindex,follow' });
  const form = `<form class="searchbox" role="search" action="/busca" data-search><input type="search" name="q" value="${esc(q)}" placeholder="Buscar notícias" aria-label="Buscar notícias" autocomplete="off" enterkeyhint="search"><button class="btn" type="submit">Buscar</button></form>`;
  if (q.length < 2) { $app.innerHTML = `<div class="wrap narrow"><h1 class="page-title">Buscar</h1>${form}<p class="muted">Digite pelo menos 2 letras.</p></div>`; return; }
  $app.innerHTML = `<div class="wrap narrow"><h1 class="page-title">Resultados para “${esc(q)}”</h1>${form}${skeletonList(4)}</div>`;
  let items;
  try { items = await searchPosts(q); } catch { if (id === navId) $app.innerHTML = `<div class="wrap">${errorState()}</div>`; return; }
  if (id !== navId) return;
  $app.innerHTML = `<div class="wrap narrow"><h1 class="page-title">Resultados para “${esc(q)}”</h1>${form}
    ${items.length ? `<p class="muted">${items.length} ${items.length === 1 ? 'notícia encontrada' : 'notícias encontradas'}</p><div class="list">${items.map(row).join('')}</div>`
      : emptyState('Nada encontrado', 'Tente outras palavras ou veja as categorias.', catChips())}</div>`;
}

// Ícones da linha de dados da matéria (relógio, olho, balão — cor de destaque, como no app).
const META_SVG = (d) => `<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="currentColor">${d}</svg>`;
const META_CLOCK = META_SVG('<path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16zm.5-13H11v6l5.2 3.2.8-1.3-4.5-2.7V7z"/>');
const META_EYE = META_SVG('<path d="M12 4.5C7 4.5 2.7 7.6 1 12c1.7 4.4 6 7.5 11 7.5s9.3-3.1 11-7.5c-1.7-4.4-6-7.5-11-7.5zm0 12.5a5 5 0 1 1 0-10 5 5 0 0 1 0 10zm0-8a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"/>');
const META_CHAT = META_SVG('<path d="M20 2H4a2 2 0 0 0-2 2v18l4-4h14a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2z"/>');

// Botão único de compartilhar (igual ao app: ícone ao lado do de salvar).
// Usa o compartilhamento nativo do aparelho; sem suporte, copia o link.
const SHARE_SVG = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/></svg>';
function shareButton(p) {
  return `<button type="button" class="share-btn" data-share="${esc(postUrl(p))}" data-title="${esc(p.title)}" aria-label="Compartilhar">${SHARE_SVG}</button>`;
}

async function viewPost(id, postId) {
  $app.innerHTML = `<div class="wrap narrow"><div class="skel skel--title"></div><div class="skel skel--hero"></div>${skeletonList(3)}</div>`;
  const [r, adR, readR] = await Promise.allSettled([fetchPost(postId), fetchAd(), fetchMostRead(5)]);
  if (id !== navId) return;
  if (r.status === 'rejected') { $app.innerHTML = `<div class="wrap">${errorState()}</div>`; return; }
  const p = r.value;
  if (!p) { return view404(true); }
  // Contagem de visualização no portal (espelha o app, mas anônima e sem login):
  // uma vez por matéria por aba. Fire-and-forget, sem travar a leitura — o
  // servidor dedupa (24 h) e ignora robôs; falha nunca quebra a página.
  recordViewOnce(p.id);
  const ad = adR.value || null, mostRead = readR.value || [];
  const path = postPath(p), cat = p.category, catHref = categoryPath(cat);
  // Redireciona para o endereço canônico (com título no link) sem recarregar.
  if (location.pathname !== path) history.replaceState({}, '', path);
  const desc = plain(p.summary || p.content, 160);
  const img = !p.cover ? '' : p.cover.includes('/image/upload/') && p.cover.includes('res.cloudinary.com')
    ? p.cover.replace('/image/upload/', '/image/upload/c_fill,w_1200,h_630,q_auto,f_jpg/')
    : p.cover.includes('/video/upload/so_') && p.cover.includes('res.cloudinary.com')
      ? p.cover.replace(/\/video\/upload\/(so_\d+)\//, '/video/upload/$1,c_fill,w_1200,h_630,q_auto/') : p.cover;
  setMeta({ title: p.title, description: desc, image: img, path, type: 'article', publishedAt: p.publishedAt,
    jsonld: { '@context': 'https://schema.org', '@graph': [
      { '@type': 'NewsArticle', headline: p.title.slice(0, 110), description: desc, image: img ? [img] : undefined,
        datePublished: p.publishedAt, dateModified: p.updatedAt || p.publishedAt, inLanguage: 'pt-BR',
        mainEntityOfPage: CONFIG.siteUrl + path, articleSection: cat || undefined,
        author: [{ '@type': p.author ? 'Person' : 'Organization', name: p.author || CONFIG.siteName }],
        publisher: { '@type': 'NewsMediaOrganization', name: CONFIG.siteName, logo: { '@type': 'ImageObject', url: CONFIG.siteUrl + CONFIG.logo } } },
      breadcrumbLd([{ name: 'Início', path: '/' }, ...(catHref ? [{ name: cat, path: catHref }] : []), { name: p.title, path }])] } });

  const blocked = p.blocks.length > 0;
  const media = p.video && !blocked
    ? `<video class="cover" controls preload="none" playsinline${p.cover ? ` poster="${esc(imgUrl(p.cover, 1200))}"` : ''} src="${esc(p.video)}"></video>`
    : coverFigure(p);
  const gallery = p.gallery.length && !blocked ? `<section class="gallery" aria-label="Galeria de imagens">${p.gallery.map((g) => `<a href="${esc(g)}" target="_blank" rel="noopener">${picture(g, 'Imagem da matéria', { w: 600, sizes: '(min-width:640px) 33vw, 50vw' })}</a>`).join('')}</section>` : '';

  $app.innerHTML = `<div class="progress" id="progress" aria-hidden="true"></div><div class="wrap">
    <div class="layout"><article class="main article">
      <nav class="crumbs" aria-label="Você está em"><a href="/" data-link>Início</a>${catHref ? `<a href="${catHref}" data-link>${esc(cat)}</a>` : ''}</nav>
      ${cat ? `<span class="badge badge--lg">${esc(cat)}</span>` : ''}
      <h1 class="article__title">${esc(p.title)}</h1>
      <p class="artmeta">
        <span class="artmeta__i">${META_CLOCK}<time datetime="${esc(p.publishedAt)}">${fmtAgo(p.publishedAt)}</time></span>
        <span class="artmeta__i" aria-label="Visualizações">${META_EYE}<span id="artviews">0</span></span>
        <span class="artmeta__i" aria-label="Comentários">${META_CHAT}<span id="artcomments">0</span></span>
      </p>
      ${p.summary ? `<p class="article__sub">${esc(p.summary)}</p>` : ''}
      <div class="artbar"><div class="favslot" id="favslot"></div>${shareButton(p)}</div>${media}
      ${blocked ? renderBlocks(p, adHtml(ad, 'inline')) : `<div class="prose">${renderContent(p.content, adHtml(ad, 'inline'))}</div>`}
      ${p.author ? `<p class="artauthor">Redator: <strong>${esc(p.author)}</strong></p>` : ''}
      ${gallery}
      <section class="block" id="comments"></section>
      <section class="block" id="related"></section></article>${sidebar(mostRead, ad)}</div></div>`;

  cleanup.push(mountBlocks($app));

  // XP de leitura (espelha o app): rolar mais de 300px OU 8s na matéria, o que vier
  // primeiro, uma única vez por visualização. Só para quem tem sessão; fire-and-forget,
  // sem atrasar a leitura. O servidor dedupa e devolve null em falha — nada quebra.
  let readAwarded = false;
  const awardReadOnce = () => { if (readAwarded || !hasSessionHint()) return; readAwarded = true; awardRead(p.id); };
  const readTimer = setTimeout(awardReadOnce, 8000);
  cleanup.push(() => clearTimeout(readTimer));

  const prog = document.getElementById('progress');
  const onScroll = () => { const h = document.documentElement; prog.style.transform = `scaleX(${Math.min(1, h.scrollTop / Math.max(1, h.scrollHeight - h.clientHeight))})`; if (h.scrollTop > 300) awardReadOnce(); };
  addEventListener('scroll', onScroll, { passive: true }); cleanup.push(() => removeEventListener('scroll', onScroll));

  // XP de compartilhamento: qualquer link/botão de compartilhamento da matéria
  // (botão de compartilhar). Fire-and-forget, sem preventDefault: a navegação segue normal.
  const onShare = (e) => { if (e.target.closest('[data-share]') && hasSessionHint()) awardShare(p.id); };
  $app.addEventListener('click', onShare);
  cleanup.push(() => $app.removeEventListener('click', onShare));

  // Visualizações e comentários (como no app). Carregamento tardio: a matéria nunca espera.
  fetchPostStats(p.id).then((st) => {
    if (id !== navId) return;
    const v = document.getElementById('artviews'), c = document.getElementById('artcomments');
    if (v) v.textContent = formatCount(st.views);
    if (c) c.textContent = formatCount(st.comments);
  }).catch(() => { /* sem contadores: ficam em 0 */ });

  // Favoritar (só local, como no app): botão de marcador na matéria.
  // Carregamento tardio — a matéria nunca espera os favoritos, e uma
  // falha aqui nunca quebra a leitura.
  import('./favorites.js').then((m) => {
    if (id !== navId) return;
    const slot = document.getElementById('favslot');
    if (!slot) return;
    m.ensureFavoritesCss(document);
    slot.innerHTML = m.favoriteButtonHtml(p, m.isFavorite(m.loadFavorites(localStorage), p.id));
    slot.addEventListener('click', (e) => {
      if (!e.target.closest('[data-fav]')) return;
      m.toggleFavoriteForPost(p, localStorage);
    });
  }).catch(() => { /* sem favoritar: a matéria continua íntegra */ });

  // Comentários (mesmo sistema do app, comments/{postId}/postComments):
  // carregamento tardio — a matéria nunca espera os comentários, e uma
  // falha aqui nunca quebra a leitura. A desmontagem vai para o cleanup
  // do roteador (ao trocar de tela).
  import('./comments.js').then((m) => {
    if (id !== navId) return;
    const host = document.getElementById('comments');
    if (host) cleanup.push(m.mountComments({ postId: p.id, postTitle: p.title, mountEl: host }));
  }).catch(() => { /* sem comentários: a matéria continua íntegra */ });

  // Relacionadas: mesma categoria + últimas do portal (carregadas depois, sem travar a leitura).
  Promise.allSettled([cat ? fetchFeed({ category: cat, limit: 6 }) : Promise.resolve([]), fetchFeed({ limit: 8 })]).then(([a, b]) => {
    if (id !== navId) return;
    const same = (a.value || []).filter((x) => x.id !== p.id).slice(0, 4);
    const used = new Set([p.id, ...same.map((x) => x.id)]);
    const others = (b.value || []).filter((x) => !used.has(x.id)).slice(0, 4);
    document.getElementById('related').innerHTML =
      (same.length ? `${sectionHead(`Mais em ${cat}`, catHref)}<div class="grid">${same.map((x) => card(x)).join('')}</div>` : '')
      + (others.length ? `${sectionHead('Últimas notícias', '/')}<div class="list">${others.map(row).join('')}</div>` : '');
  });
}

function viewPage(key) {
  const pg = PAGES[key];
  setMeta({ title: pg.title, description: pg.description, path: '/' + key });
  // Fale Conosco: layout próprio (hero + cartões), igual à tela do app; o <h1> fica no hero.
  if (pg.layout === 'contact') { $app.innerHTML = `<div class="wrap narrow">${pg.html}</div>`; return; }
  // Termos / Privacidade: layout próprio (hero, índice, seções), texto único em legal-content.js.
  if (pg.layout === 'legal') { $app.innerHTML = legalPageHtml(key); cleanup.push(initLegalPage($app)); return; }
  $app.innerHTML = `<div class="wrap narrow"><nav class="crumbs" aria-label="Você está em"><a href="/" data-link>Início</a><span>${esc(pg.title)}</span></nav>
    <h1 class="page-title">${esc(pg.title)}</h1><div class="prose">${pg.html}</div></div>`;
}

function view404(post = false) {
  setMeta({ title: 'Página não encontrada', robots: 'noindex,follow' });
  $app.innerHTML = `<div class="wrap">${emptyState(post ? 'Matéria não encontrada' : 'Página não encontrada',
    post ? 'Ela pode ter sido removida ou o link está incorreto.' : 'O endereço não existe.', '<a class="btn" href="/" data-link>Ir para o início</a>')}</div>`;
}

// ── Roteamento ──────────────────────────────────────────────────────────────
const cleanup = [];
const AUTH_ROUTES = new Set(['/entrar', '/cadastro', '/recuperar-senha', '/completar-perfil', '/perfil', '/ranking']);
// Contexto entregue às telas de conta (carregadas sob demanda).
const hostFor = (id) => ({ $app, setMeta, navigate, cleanup, current: () => id === navId });
function route() {
  const id = ++navId;
  stopCarousel(); cleanup.splice(0).forEach((f) => f());
  closeDrawer();
  const path = decodeURIComponent(location.pathname).replace(/\/+$/, '') || '/';
  document.body.classList.toggle('route-sem-rodape', path === '/perfil' || path === '/check-in' || path === '/ranking'); // sem rodapé no perfil, no check-in e no ranking
  let m;
  const run = async () => {
    if (path === '/') return viewHome(id);
    if ((m = /^\/categoria\/([a-z0-9-]+)$/.exec(path))) { const c = categoryBySlug(m[1]); return c ? viewCategory(id, c) : view404(); }
    if (path === '/videos') return viewVideos(id);
    if (path === '/pets') return viewPets(id);
    if (path === '/notificacoes') return viewNotifications(id);
    if (path === '/favoritos') return viewFavorites(id);
    if (path === '/check-in') return viewCheckin(id);
    if (path === '/premium') return viewPremium(id);
    if (path === '/avatares-premium') return viewPremiumAvatars(id);
    if (path === '/minha-assinatura') return viewSubscription(id);
    if (path === '/configuracoes') return viewSettings(id);
    if (path === '/mais-lidas') return viewMostRead(id);
    if (path === '/busca') return viewSearch(id);
    if (AUTH_ROUTES.has(path)) { const ui = await import('./auth-ui.js'); return ui.renderAuthRoute(path, hostFor(id)); }
    if ((m = /^\/materia\/([A-Za-z0-9_-]+)(\/.*)?$/.exec(path))) return viewPost(id, m[1]);
    if ((m = /^\/([a-z]+)$/.exec(path)) && PAGES[m[1]]) return viewPage(m[1]);
    return view404();
  };
  run().then(() => { if (id === navId) { track(); highlightNav(path); } })
    .catch(() => { if (id === navId) $app.innerHTML = `<div class="wrap">${errorState()}</div>`; });
}

function navigate(href) {
  if (href === location.pathname + location.search) { scrollTo(0, 0); return; }
  history.pushState({}, '', href);
  scrollTo(0, 0);
  route();
}

function highlightNav(path) {
  document.querySelectorAll('.catnav a').forEach((a) => a.toggleAttribute('aria-current', a.getAttribute('href') === path));
}

// Menu mobile
const drawer = document.getElementById('drawer'), burger = document.getElementById('burger');
function openDrawer() { drawer.hidden = false; requestAnimationFrame(() => drawer.classList.add('open')); burger.setAttribute('aria-expanded', 'true'); document.body.classList.add('lock'); drawer.querySelector('a,button')?.focus(); }
function closeDrawer() { if (drawer.hidden) return; drawer.classList.remove('open'); burger.setAttribute('aria-expanded', 'false'); document.body.classList.remove('lock'); setTimeout(() => { if (!drawer.classList.contains('open')) drawer.hidden = true; }, 200); }
burger.addEventListener('click', () => (drawer.hidden ? openDrawer() : closeDrawer()));
drawer.addEventListener('click', (e) => { if (e.target === drawer || e.target.closest('[data-close]')) closeDrawer(); });
addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeDrawer(); closeSearch(); } });

// Busca do cabeçalho (mobile abre/fecha; desktop sempre visível)
const searchBar = document.getElementById('searchbar'), searchToggle = document.getElementById('search-toggle');
function closeSearch() { searchBar.classList.remove('open'); searchToggle.setAttribute('aria-expanded', 'false'); }
searchToggle.addEventListener('click', () => {
  const open = searchBar.classList.toggle('open');
  searchToggle.setAttribute('aria-expanded', String(open));
  if (open) searchBar.querySelector('input').focus();
});

// Cliques globais: links internos, tentar de novo, copiar, compartilhar, buscar
document.addEventListener('click', async (e) => {
  const a = e.target.closest('a[data-link]');
  if (a && !e.defaultPrevented && e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !a.target) {
    e.preventDefault(); navigate(a.getAttribute('href')); return;
  }
  if (e.target.closest('[data-retry]')) { route(); return; }
  const sh = e.target.closest('[data-share]');
  if (sh) {
    const url = sh.dataset.share, title = sh.dataset.title;
    if (navigator.share) { try { await navigator.share({ title, url }); } catch { /* cancelado */ } return; }
    const label = sh.getAttribute('aria-label');
    try { await navigator.clipboard.writeText(url); sh.setAttribute('aria-label', 'Link copiado!'); sh.classList.add('is-done'); }
    catch { sh.setAttribute('aria-label', 'Copie pela barra do navegador'); }
    setTimeout(() => { sh.setAttribute('aria-label', label); sh.classList.remove('is-done'); }, 2000);
    return;
  }
});
document.addEventListener('submit', (e) => {
  const f = e.target.closest('form[data-search]');
  if (!f) return;
  e.preventDefault();
  const q = new FormData(f).get('q').toString().trim();
  if (q) { closeSearch(); closeDrawer(); navigate(`/busca?q=${encodeURIComponent(q)}`); }
});
addEventListener('popstate', route);

const yearEl = document.getElementById('year');
if (yearEl) yearEl.textContent = new Date().getFullYear();
if (CONFIG.searchConsoleToken) {
  const m = document.createElement('meta'); m.name = 'google-site-verification'; m.content = CONFIG.searchConsoleToken; document.head.appendChild(m);
}
history.scrollRestoration = 'manual';
initAnalytics();

// Categorias gerenciáveis: o HTML estático (nav, drawer, rodapé) traz a lista
// fixa como fallback inicial/SEO; antes da primeira tela, tenta buscar a
// coleção `categories` e repinta as 3 navs. A corrida com timeout garante
// que um Firestore lento nunca trave a página (segue com o fallback).
// Barra de categorias no visual do app (category_bar.dart): chip arredondado com
// ícone num círculo e a cor própria de cada cidade/categoria. Os ícones são SVG
// próprios (o app usa FontAwesome); categoria nova, sem estilo, usa o laranja.
const CAT_ICONS = {"home": "<path d=\"M3 11 12 3l9 8\"/><path d=\"M5 10v10h5v-6h4v6h5V10\"/>", "columns": "<path d=\"M3 9.5 12 4l9 5.5\"/><path d=\"M5.5 11v7M10 11v7M14 11v7M18.5 11v7M3 20.5h18\"/>", "tree": "<path d=\"M12 3 6.5 11h3L5.5 17h13l-4-6h3z\"/><path d=\"M12 17v4\"/>", "water": "<path d=\"M3 8c2-2 3.5-2 5.5 0s3.5 2 5.5 0 3.5-2 5.5 0\"/><path d=\"M3 13c2-2 3.5-2 5.5 0s3.5 2 5.5 0 3.5-2 5.5 0\"/><path d=\"M3 18c2-2 3.5-2 5.5 0s3.5 2 5.5 0 3.5-2 5.5 0\"/>", "wheat": "<path d=\"M12 21V7\"/><path d=\"M12 8c-2.5-.8-3.5-3-3.5-5 2.5.8 3.5 3 3.5 5z\"/><path d=\"M12 8c2.5-.8 3.5-3 3.5-5-2.5.8-3.5 3-3.5 5z\"/><path d=\"M12 14c-2.5-.8-3.5-3-3.5-5\"/><path d=\"M12 14c2.5-.8 3.5-3 3.5-5\"/>", "pin": "<path d=\"M12 21s-6-5.2-6-10a6 6 0 0 1 12 0c0 4.8-6 10-6 10z\"/><circle cx=\"12\" cy=\"11\" r=\"2\"/>", "flag": "<path d=\"M5 21V4\"/><path d=\"M5 4h12l-2.5 4L17 12H5\"/>", "globe": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M3 12h18\"/><path d=\"M12 3c3 3.5 3 14 0 18-3-4-3-14.5 0-18z\"/>", "ball": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"m12 8 3.5 2.5-1.3 4.2H9.8L8.5 10.5z\"/><path d=\"M12 3v5M20.5 9.5 15.5 10.5M17.5 19l-3.3-4.3M6.5 19l3.3-4.3M3.5 9.5l5 1\"/>", "heart": "<path d=\"M20.8 5.6a5 5 0 0 0-7.1 0L12 7.3l-1.7-1.7a5 5 0 0 0-7.1 7.1L12 21.5l8.8-8.8a5 5 0 0 0 0-7.1z\"/>", "film": "<rect x=\"3\" y=\"5\" width=\"18\" height=\"14\" rx=\"2\"/><path d=\"M7 5v14M17 5v14M3 9.5h4M3 14.5h4M17 9.5h4M17 14.5h4\"/>", "city": "<path d=\"M4 21V9h6v12\"/><path d=\"M10 21V4h10v17\"/><path d=\"M13 8h4M13 12h4M13 16h4M2 21h20\"/>", "scale": "<path d=\"M12 3v18M7 21h10M5 7h14\"/><path d=\"M5 7 2 14a3 3 0 0 0 6 0z\"/><path d=\"m19 7-3 7a3 3 0 0 0 6 0z\"/>", "play": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M10 8.5v7l6-3.5z\"/>", "trophy": "<path d=\"M8 4h8v5a4 4 0 0 1-8 0V4z\"/><path d=\"M8 5H4.5a3.5 3.5 0 0 0 3.6 4.4M16 5h3.5a3.5 3.5 0 0 1-3.6 4.4M12 13v3M8.5 20h7M10 16h4\"/>", "tag": "<path d=\"M3 12V4h8l10 10-8 8z\"/><circle cx=\"7.5\" cy=\"8.5\" r=\"1\"/>"};
const CAT_STYLE = {"inicio": {"i": "home", "c": "#ff6b00"}, "horizonte": {"i": "columns", "c": "#ff6b00"}, "pacajus": {"i": "tree", "c": "#43a047"}, "itaitinga": {"i": "water", "c": "#1e88e5"}, "chorozinho": {"i": "wheat", "c": "#ffb300"}, "ceara": {"i": "pin", "c": "#00acc1"}, "brasil": {"i": "flag", "c": "#43a047"}, "mundo": {"i": "globe", "c": "#5c6bc0"}, "esportes": {"i": "ball", "c": "#26c6da"}, "saude": {"i": "heart", "c": "#ef5350"}, "entretenimento": {"i": "film", "c": "#ab47bc"}, "fortaleza": {"i": "city", "c": "#ff7043"}, "politica": {"i": "scale", "c": "#7e57c2"}, "videos": {"i": "play", "c": "#e53935"}, "ranking": {"i": "trophy", "c": "#ffb300"}};
const catChip = (href, label, key) => {
  const st = CAT_STYLE[key] || { i: 'tag', c: '#ff6b00' };
  return `<li><a href="${href}" data-link style="--cc:${st.c}"><span class="cn-ic"><svg viewBox="0 0 24 24" aria-hidden="true">${CAT_ICONS[st.i]}</svg></span><span>${esc(label)}</span></a></li>`;
};

function repaintStaticNavs() {
  const cats = getCategories();
  const catnav = document.querySelector('.catnav ul');
  if (catnav) {
    catnav.innerHTML = catChip('/', 'Início', 'inicio')
      + cats.map((c) => catChip(`/categoria/${c.slug}`, c.name, c.slug)).join('')
      + catChip('/videos', 'Vídeos', 'videos') + catChip('/ranking', 'Ranking', 'ranking');
  }
  const ftr = document.querySelector('.ftr__cats');
  if (ftr) {
    ftr.innerHTML = cats.map((c) => `<li><a href="/categoria/${c.slug}" data-link>${esc(c.name)}</a></li>`).join('');
  }
}

async function boot() {
  const list = await Promise.race([
    fetchCategories().catch(() => null),
    new Promise((resolve) => setTimeout(() => resolve(null), 1500)),
  ]);
  if (list) { setCategories(list); repaintStaticNavs(); }
  // Contagem de visitantes do site: uma vez por sessão, em segundo plano.
  // Fire-and-forget, sem travar o boot — o servidor dedupa (24 h) e ignora
  // robôs; falha nunca quebra a página (ver views.js).
  recordVisitOnce();
  // XP por tempo online: batimento de 60 s (só com aba visível, online e
  // logado); o servidor mede o tempo e desconta o que o app creditou.
  startOnlineHeartbeat();
  route();
}
boot();
// O cabeçalho observa a conta em toda página: entrar ou sair repinta o
// avatar na hora, sem recarregar — mesmo quando a página abriu deslogada.
import('./auth-ui.js').then((m) => m.initHeader()).catch(() => { /* sem conta: mantém "Entrar" */ });
// Sino de notificações no cabeçalho (badge de não-lidas, como no app).
import('./notifications.js').then((m) => { const b = document.getElementById('nbell'); if (b) m.initNotificationBell(b); }).catch(() => { /* sem sino */ });
// Push no navegador (OneSignal Web): inicializa o SDK e associa a
// assinatura web à conta (external_id = uid) a cada mudança de login —
// como o app faz. Ao sair, desassocia (OneSignal.logout()).
import('./onesignal-web.js').then(async (m) => {
  const os = await m.initOneSignalWeb();
  if (!os) return;
  const F = await import('./firebase.js');
  await F.onUserChange((u) => {
    if (u) m.oneSignalLogin(u.uid, os);
    else m.oneSignalLogout(os);
  });
}).catch(() => { /* sem push web */ });
// Aviso suave de notificações: o site pergunta poucos segundos depois da
// entrada; o pedido oficial do navegador só aparece se a pessoa tocar em
// "Ativar notificações" (ver push-prompt.js).
import('./push-prompt.js').then((m) => m.initPushPrompt()).catch(() => { /* sem aviso de push */ });