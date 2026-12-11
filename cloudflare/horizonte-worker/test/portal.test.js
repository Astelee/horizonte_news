import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/index.js';
import { createPortalHandler, renderHomePage, findUrgentPost, isXpEventActive, xpEventConfig, renderSitemap, renderNewsSitemap, contentToParagraphs, slugify, normalizeCategories, rankingItem, videoThumb } from '../src/portal.js';
import { fakeFirestore } from './helpers.js';

const TEMPLATE = `<!DOCTYPE html><html lang="pt-BR"><head>
<meta charset="utf-8">
<title>Horizonte News — padrão</title>
<meta name="description" content="padrão">
<meta name="robots" content="index,follow">
<link rel="canonical" href="https://horizontenews.app.br/">
<meta property="og:site_name" content="Horizonte News">
<meta property="og:title" content="Horizonte News">
<meta property="og:image" content="https://horizontenews.app.br/noticia/icon.png">
<meta name="twitter:card" content="summary_large_image">
</head><body><main id="app" tabindex="-1"><noscript>x</noscript></main></body></html>`;

const POST = {
  status: 'publicado', titulo: 'Prefeitura anuncia "obra" <b>nova</b> em Pacajus', resumo: '<p>Resumo da obra.</p>',
  conteudo: 'Primeiro parágrafo.\n\nSegundo <b>negrito</b> & mais.<script>alert(1)</script>\n\nTerceiro.',
  categoria: 'Pacajus', autorNome: 'Redação',
  capaUrl: 'https://res.cloudinary.com/demo/image/upload/v1/pasta/capa.jpg',
  publicadoEm: new Date('2026-12-05T20:00:00Z'), atualizadoEm: new Date('2026-12-06T10:00:00Z'),
};
const SLUG = slugify(POST.titulo);

function make(docs = { 'noticias/abc123': POST }, extra = {}) {
  const fs = fakeFirestore(docs);
  fs.queryRecent = extra.queryRecent || (async (col, { limit }) =>
    [...fs.docs.keys()].filter((p) => p.startsWith('noticias/')).map((p) => ({ id: p.split('/')[1], ...fs.docs.get(p) }))
      .filter((d) => d.status === 'publicado').slice(0, limit));
  const fetched = [];
  const handler = createPortalHandler({
    fs, env: {}, getCache: () => null, now: () => new Date('2026-12-06T12:00:00Z').getTime(),
    fetchOrigin: extra.fetchOrigin || (async (req) => { fetched.push(req.url); return new Response(TEMPLATE, { headers: { 'content-type': 'text/html' } }); }),
  });
  const get = (path, method = 'GET') => handler(new Request(`https://horizontenews.app.br${path}`, { method }), path);
  return { fs, get, fetched };
}

test('matéria publicada: title, canonical, Open Graph e JSON-LD NewsArticle no HTML', async () => {
  const { get, fetched } = make();
  const res = await get(`/materia/abc123/${SLUG}`);
  const html = await res.text();
  assert.equal(res.status, 200);
  assert.match(fetched[0], /\/index\.html$/);
  assert.match(html, /<title>Prefeitura anuncia &quot;obra&quot; nova em Pacajus \| Horizonte News<\/title>/);
  assert.equal((html.match(/<title>/g) || []).length, 1);
  assert.match(html, new RegExp(`<link rel="canonical" href="https://horizontenews.app.br/materia/abc123/${SLUG}" />`));
  assert.match(html, /og:image" content="https:\/\/res\.cloudinary\.com\/demo\/image\/upload\/c_fill,w_1200,h_630,q_auto,f_jpg\/v1\/pasta\/capa\.jpg"/);
  assert.match(html, /og:type" content="article"/);
  assert.match(html, /og:site_name/); // mantido do template
  assert.equal((html.match(/og:title/g) || []).length, 1);
  assert.match(html, /name="robots" content="index,follow,max-image-preview:large"/);
  assert.match(html, /<script id="jsonld" type="application\/ld\+json">/); // mesmo id do cliente: setMeta() remove este bloco antes de injetar o seu — nunca dois NewsArticle
  const ld = JSON.parse(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/.exec(html)[1]);
  assert.equal(ld['@graph'][0]['@type'], 'NewsArticle');
  assert.equal(ld['@graph'][0].datePublished, '2026-12-05T20:00:00.000Z');
  assert.equal(ld['@graph'][1].itemListElement.length, 3); // Início > Pacajus > matéria
  assert.match(res.headers.get('cache-control'), /s-maxage=300/);
});

test('texto da matéria vai no HTML, escapado e sem scripts', async () => {
  const { get } = make();
  const html = await (await get(`/materia/abc123/${SLUG}`)).text();
  assert.match(html, /<main id="app"[^>]*><div class="wrap narrow">/);
  assert.match(html, /<p>Primeiro parágrafo\.<\/p>/);
  assert.match(html, /<p>Segundo negrito &amp; mais\.alert\(1\)<\/p>|<p>Segundo negrito &amp; mais\.<\/p>/);
  assert.equal(html.includes('<script>alert'), false);
  assert.equal(html.includes('<b>'), false);
  assert.equal(contentToParagraphs('<p>A</p><p>B &amp; C</p>'), '<p>A</p><p>B &amp; C</p>');
});

test('matéria com legenda: figura da capa com <figcaption> escapado no pré-render', async () => {
  const { get } = make({ 'noticias/abc123': { ...POST, capaLegenda: 'A prefeita visita a obra <script>x</script>.' } });
  const html = await (await get(`/materia/abc123/${SLUG}`)).text();
  assert.match(html, /<figure class="cover"><img src="https:\/\/res\.cloudinary\.com\/demo\/image\/upload\/v1\/pasta\/capa\.jpg" alt="Prefeitura anuncia &quot;obra&quot; nova em Pacajus"/);
  assert.match(html, /<figcaption>A prefeita visita a obra &lt;script&gt;x&lt;\/script&gt;\.<\/figcaption>/);
  assert.equal(html.includes('<script>x</script>'), false);
});

test('matéria sem legenda: figura da capa vai ao pré-render, sem <figcaption>', async () => {
  const { get } = make();
  const html = await (await get(`/materia/abc123/${SLUG}`)).text();
  assert.match(html, /<figure class="cover"><img /);
  assert.equal(html.includes('<figcaption>'), false);
});

test('slug errado ou ausente: redireciona 301 para o endereço canônico', async () => {
  const { get } = make();
  for (const p of ['/materia/abc123', '/materia/abc123/qualquer-coisa']) {
    const res = await get(p);
    assert.equal(res.status, 301);
    assert.equal(res.headers.get('location'), `/materia/abc123/${SLUG}`);
  }
});

test('rascunho, despublicada e inexistente: 404 com noindex e sem vazar conteúdo', async () => {
  for (const doc of [{ ...POST, status: 'rascunho' }, { ...POST, status: 'despublicado' }, null]) {
    const { get } = make(doc ? { 'noticias/abc123': doc } : {});
    const res = await get('/materia/abc123/x');
    const html = await res.text();
    assert.equal(res.status, 404);
    assert.match(html, /name="robots" content="noindex,follow"/);
    assert.equal(html.includes('Prefeitura'), false);
  }
  const { get, fs } = make();
  let reads = 0; const orig = fs.get; fs.get = async (p) => { reads++; return orig(p); };
  assert.equal((await get('/materia/a$b/x')).status, 404);
  assert.equal(reads, 0); // id inválido nem consulta o Firestore
});

test('Firestore fora do ar: entrega o portal normal (200), sem derrubar a página', async () => {
  const { get, fs } = make();
  fs.get = async () => { throw new Error('boom'); };
  const res = await get(`/materia/abc123/${SLUG}`);
  assert.equal(res.status, 200);
  assert.match(await res.text(), /id="app"/);
});

test('Hosting fora do ar: devolve a resposta dele; HEAD sem corpo', async () => {
  const down = make(undefined, { fetchOrigin: async () => new Response('erro', { status: 502 }) });
  assert.equal((await down.get(`/materia/abc123/${SLUG}`)).status, 502);
  const { get } = make();
  const res = await get(`/materia/abc123/${SLUG}`, 'HEAD');
  assert.equal(res.status, 200);
  assert.equal(await res.text(), '');
});

test('sitemap.xml: páginas fixas + matérias com lastmod; XML válido e escapado', async () => {
  const docs = { 'noticias/a': POST, 'noticias/b': { ...POST, titulo: 'Tom & Jerry', atualizadoEm: null }, 'noticias/c': { ...POST, status: 'rascunho' } };
  const { get } = make(docs);
  const res = await get('/sitemap.xml');
  const xml = await res.text();
  assert.equal(res.headers.get('content-type'), 'application/xml; charset=utf-8');
  assert.match(xml, /<loc>https:\/\/horizontenews\.app\.br\/<\/loc>/);
  assert.match(xml, /<loc>https:\/\/horizontenews\.app\.br\/categoria\/ceara<\/loc>/);
  assert.match(xml, /<loc>https:\/\/horizontenews\.app\.br\/privacidade<\/loc>/);
  assert.match(xml, new RegExp(`/materia/a/${SLUG}</loc><lastmod>2026-12-06T10:00:00.000Z</lastmod>`));
  assert.match(xml, /\/materia\/b\/tom-jerry<\/loc><lastmod>2026-12-05T20:00:00.000Z/);
  assert.equal(xml.includes('/materia/c/'), false); // rascunho nunca entra
  assert.equal((xml.match(/<urlset/g) || []).length, 1);
});

test('sitemap-news.xml: só matérias das últimas 48 h', () => {
  const posts = [
    { id: 'n1', titulo: 'Nova', publicadoEm: new Date('2026-12-06T08:00:00Z') },
    { id: 'o1', titulo: 'Velha', publicadoEm: new Date('2026-12-01T08:00:00Z') },
  ];
  const xml = renderNewsSitemap({ host: 'h.com', posts, nowMs: new Date('2026-12-06T12:00:00Z').getTime() });
  assert.match(xml, /\/materia\/n1\//);
  assert.equal(xml.includes('/materia/o1/'), false);
  assert.match(xml, /<news:name>Horizonte News<\/news:name>/);
  assert.match(renderSitemap({ host: 'h.com', posts: [] }), /<urlset/);
});

test('sitemap: erro do Firestore vira 503 (não cacheado), nunca XML vazio', async () => {
  const { get } = make(undefined, { queryRecent: async () => { throw new Error('x'); } });
  const res = await get('/sitemap.xml');
  assert.equal(res.status, 503);
  assert.equal(res.headers.get('cache-control'), 'no-store');
});

test('createApp: GET do portal responde; rotas existentes continuam iguais', async () => {
  const { get } = make();
  const app = createApp({ env: {}, verifyIdToken: async () => ({}), notify: {}, billing: {}, portal: (req, path) => get(path, req.method) });
  assert.equal((await app(new Request('https://x.test/sitemap.xml'))).status, 200);
  assert.equal((await app(new Request(`https://x.test/materia/abc123/${SLUG}`))).status, 200);
  assert.equal((await app(new Request('https://x.test/v1/health'))).status, 200);
  assert.equal((await app(new Request('https://x.test/qualquer'))).status, 405); // GET desconhecido como antes
  assert.equal((await app(new Request('https://x.test/v1/notify/news', { method: 'POST' }))).status, 401);
  const semPortal = createApp({ env: {}, verifyIdToken: async () => ({}), notify: {}, billing: {} });
  assert.equal((await semPortal(new Request('https://x.test/sitemap.xml'))).status, 405);
});

// ── Feed JSON do portal ─────────────────────────────────────────────────────
function makeFeed(docs, { cache = null } = {}) {
  const fs = fakeFirestore(docs);
  const queries = [];
  fs.queryRecent = async (col, opts) => {
    queries.push([col, opts]);
    let rows = [...fs.docs.keys()].filter((p) => p.startsWith(`${col}/`)).map((p) => ({ id: p.split('/')[1], ...fs.docs.get(p) }));
    for (const [f, v] of opts.where || []) rows = rows.filter((d) => d[f] === v);
    if (opts.before) rows = rows.filter((d) => d.publicadoEm < opts.before);
    const key = opts.orderBy; rows.sort((a, b) => (b[key] > a[key] ? 1 : -1));
    return rows.slice(0, opts.limit);
  };
  const store = new Map();
  const getCache = cache ? () => ({ match: async (r) => store.get(r.url)?.clone(), put: async (r, res) => { store.set(r.url, res); } }) : () => null;
  const handler = createPortalHandler({ fs, env: {}, getCache, fetchOrigin: async () => new Response(TEMPLATE, { headers: { 'content-type': 'text/html' } }) });
  const get = (qs) => handler(new Request(`https://horizontenews.app.br/portal-feed.json${qs}`), '/portal-feed.json');
  return { fs, queries, get };
}
const D = (h) => new Date(`2026-12-05T${String(h).padStart(2, '0')}:00:00Z`);
const FEED_DOCS = {
  'noticias/a': { ...POST, titulo: 'A', publicadoEm: D(20), conteudo: 'TEXTO LONGO NAO DEVE VAZAR' },
  'noticias/b': { ...POST, titulo: 'B', publicadoEm: D(19), categoria: 'Ceará', videoUrl: 'https://res.cloudinary.com/d/video/upload/v1/b.mp4' },
  'noticias/c': { ...POST, titulo: 'C', publicadoEm: D(18), status: 'rascunho' },
  'noticias/d': { ...POST, titulo: 'D', publicadoEm: D(17) },
  'post_views/d': { totalViews: 50 }, 'post_views/a': { totalViews: 90 }, 'post_views/c': { totalViews: 80 }, 'post_views/zz': { totalViews: 70 },
  'app_config/global': { adsBarMode: 'partner', adsPartnerName: 'Loja X', adsPartnerImageUrl: 'https://img.x/ad.png', adsPartnerLinkUrl: 'https://loja.x' },
};

test('feed: só publicadas, só campos de lista (sem texto da matéria), com cache e CORS-safe', async () => {
  const { get } = makeFeed(FEED_DOCS);
  const res = await get('');
  const json = await res.json();
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /application\/json/);
  assert.match(res.headers.get('cache-control'), /s-maxage=120/);
  assert.deepEqual(json.posts.map((p) => p.id), ['a', 'b', 'd']); // rascunho 'c' fora, mais novo primeiro
  assert.equal(JSON.stringify(json).includes('NAO DEVE VAZAR'), false);
  assert.equal(json.posts[0].publicadoEm, '2026-12-05T20:00:00.000Z');
});

test('feed: legenda da capa (`capaLegenda`) vai no item; sem ela, string vazia', async () => {
  const docs = { ...FEED_DOCS, 'noticias/a': { ...FEED_DOCS['noticias/a'], capaLegenda: 'Legenda de A' } };
  const { get } = makeFeed(docs);
  const json = await (await get('')).json();
  assert.equal(json.posts.find((p) => p.id === 'a').capaLegenda, 'Legenda de A');
  assert.equal(json.posts.find((p) => p.id === 'b').capaLegenda, '');
});

test('feed: categoria, limite e cursor `before` validados; categoria inventada = 400', async () => {
  const { get, queries } = makeFeed(FEED_DOCS);
  assert.deepEqual((await (await get('?categoria=Ceará')).json()).posts.map((p) => p.id), ['b']);
  assert.equal((await get('?categoria=Inventada')).status, 400);
  const r = await (await get('?limit=1&before=2026-12-05T19:30:00Z')).json();
  assert.deepEqual(r.posts.map((p) => p.id), ['b']);
  await get('?limit=9999'); assert.equal(queries.at(-1)[1].limit, 60); // teto
  await get('?before=lixo'); assert.equal(queries.at(-1)[1].before, null); // cursor inválido é ignorado
});

test('feed: vídeos, mais lidas e banner', async () => {
  const { get } = makeFeed(FEED_DOCS);
  const v = await (await get('?tipo=videos')).json();
  assert.deepEqual(v.posts.map((p) => p.id), ['b']);
  assert.match((await get('?tipo=videos')).headers.get('cache-control'), /s-maxage=900/);
  const m = await (await get('?tipo=mais')).json();
  assert.deepEqual(m.posts.map((p) => p.id), ['a', 'd']); // 'c' é rascunho, 'zz' não existe
  const ad = await (await get('?tipo=ad')).json();
  assert.deepEqual(ad.ad, { name: 'Loja X', image: 'https://img.x/ad.png', link: 'https://loja.x' });
  const off = makeFeed({ ...FEED_DOCS, 'app_config/global': { adsBarMode: 'admob' } });
  assert.deepEqual(await (await off.get('?tipo=ad')).json(), { ad: null });
  const bad = makeFeed({ ...FEED_DOCS, 'app_config/global': { adsBarMode: 'partner', adsPartnerImageUrl: 'http://inseguro/x.png', adsPartnerLinkUrl: 'https://l.x' } });
  assert.deepEqual(await (await bad.get('?tipo=ad')).json(), { ad: null }); // imagem só https
});

test('feed: segunda chamada vem do cache (0 leituras) e parâmetros inventados não furam o cache', async () => {
  const { get, queries } = makeFeed(FEED_DOCS, { cache: true });
  await get('?limit=5'); await get('?limit=5&lixo=1&x=2'); await get('?tipo=feed&limit=5');
  assert.equal(queries.length, 1);
});

test('feed: Firestore fora do ar = 503 sem cache', async () => {
  const { get, fs } = makeFeed(FEED_DOCS);
  fs.queryRecent = async () => { throw new Error('x'); };
  const res = await get('');
  assert.equal(res.status, 503); assert.equal(res.headers.get('cache-control'), 'no-store');
});

test('feed: destaque manual (campo `destaque`), mais novo primeiro, no máximo 5, só publicadas', async () => {
  const docs = { ...FEED_DOCS,
    'noticias/e': { ...POST, titulo: 'E', publicadoEm: D(10), destaque: true },
    'noticias/f': { ...POST, titulo: 'F', publicadoEm: D(15), destaque: true },
    'noticias/g': { ...POST, titulo: 'G', publicadoEm: D(21), destaque: true, status: 'rascunho' },
    'noticias/h': { ...POST, titulo: 'H', publicadoEm: D(5), destaque: false } };
  const { get, queries } = makeFeed(docs);
  const json = await (await get('?tipo=destaque')).json();
  assert.deepEqual(json.posts.map((p) => p.id), ['f', 'e']); // rascunho 'g' e não-destaque 'h' ficam fora
  const q = queries.at(-1)[1];
  assert.deepEqual(q.where, [['status', 'publicado'], ['destaque', true]]);
  assert.equal(q.orderBy, undefined); // só igualdades: sem índice composto novo
  assert.match((await get('?tipo=destaque')).headers.get('cache-control'), /s-maxage=120/);
});

test('feed: matéria patrocinada carrega o selo e o nome do patrocinador', async () => {
  const { get } = makeFeed({ 'noticias/p': { ...POST, patrocinado: true, patrocinador: 'Loja X' }, 'noticias/q': { ...POST, publicadoEm: D(1), patrocinado: false, patrocinador: 'Esquecido' } });
  const [p, q] = (await (await get('')).json()).posts;
  assert.equal(p.patrocinado, true); assert.equal(p.patrocinador, 'Loja X');
  assert.equal(q.patrocinado, false); assert.equal(q.patrocinador, ''); // sem patrocínio, o nome não vaza
});

test('feed: anúncios por espaço — ausente, ativo, desligado e inválido', async () => {
  const cfg = {
    top: { enabled: true, name: 'Topo SA', imageUrl: 'https://img.x/t.png', linkUrl: 'https://t.x' },
    feed: { enabled: false, name: 'Desligado', imageUrl: 'https://img.x/f.png', linkUrl: 'https://f.x' },
    side: { enabled: true, name: 'Sem link', imageUrl: 'https://img.x/s.png', linkUrl: '' },
    article: { enabled: true, name: 'Img insegura', imageUrl: 'http://img.x/a.png', linkUrl: 'https://a.x' },
    footer: { enabled: true, name: 'Link ruim', imageUrl: 'https://img.x/r.png', linkUrl: 'javascript:alert(1)' },
  };
  const { slots } = await (await makeFeed({ 'app_config/portal_ads': cfg }).get('?tipo=anuncios')).json();
  assert.deepEqual(slots.top, { name: 'Topo SA', image: 'https://img.x/t.png', link: 'https://t.x' });
  assert.equal(slots.feed, null);                       // desligado
  assert.deepEqual(slots.side, { name: 'Sem link', image: 'https://img.x/s.png', link: '' }); // link é opcional
  assert.equal(slots.article, null);                    // imagem http: recusada
  assert.equal(slots.footer, null);                     // link javascript: recusado
  const none = await (await makeFeed({}).get('?tipo=anuncios')).json();
  assert.deepEqual(none, { slots: {} });                // sem documento: nenhum espaço configurado
  const partial = await (await makeFeed({ 'app_config/portal_ads': { top: cfg.top } }).get('?tipo=anuncios')).json();
  assert.deepEqual(Object.keys(partial.slots), ['top']); // espaços não salvos ficam ausentes
  assert.match((await makeFeed({}).get('?tipo=anuncios')).headers.get('cache-control'), /s-maxage=300/);
});

// ── Categorias dinâmicas (coleção `categories`) ─────────────────────────────
test('normalizeCategories: ordena por order, ignora inativo e inválido, usa o id como slug', () => {
  assert.deepEqual(normalizeCategories([
    { id: 'b', name: 'B', slug: 'b', order: 2, active: true },
    { id: 'a', name: 'A', order: 1, active: true },           // slug vem do id
    { id: 'c', name: 'C', slug: 'c', active: false },          // inativo fora
    { id: 'd', name: '', slug: 'd' },                          // sem nome fora
    { id: 'Slug Inválido', name: 'E', slug: 'Também Inválido!' }, // slug e id inválidos fora
    { id: 'f', name: 'F', slug: 'f' },                         // sem order: vai para o fim
  ]), [['A', 'a'], ['B', 'b'], ['F', 'f']]);
});

const CAT_DOCS = {
  'noticias/f1': { ...POST, titulo: 'F1', categoria: 'Fortaleza', publicadoEm: D(20) },
  'noticias/f2': { ...POST, titulo: 'F2', categoria: 'Política', publicadoEm: D(19) },
  'noticias/f3': { ...POST, titulo: 'F3', categoria: 'Horizonte', publicadoEm: D(18) },
  'categories/fortaleza': { name: 'Fortaleza', slug: 'fortaleza', order: 11, active: true },
  'categories/politica': { name: 'Política', slug: 'politica', order: 12, active: true },
  'categories/velha': { name: 'Velha', slug: 'velha', order: 1, active: false },
};

test('feed: lista dinâmica valida as categorias novas e ignora a inativa', async () => {
  const { get } = makeFeed(CAT_DOCS);
  assert.deepEqual((await (await get('?categoria=Fortaleza')).json()).posts.map((p) => p.id), ['f1']);
  assert.deepEqual((await (await get('?categoria=Política')).json()).posts.map((p) => p.id), ['f2']);
  assert.equal((await get('?categoria=Velha')).status, 400); // inativa: fora da lista
  // Com a coleção preenchida ela vira a fonte única: 'Horizonte' não está nela.
  assert.equal((await get('?categoria=Horizonte')).status, 400);
});

test('feed: sem docs na coleção, a validação usa a lista fixa (Política ainda não existe)', async () => {
  const { get } = makeFeed(FEED_DOCS);
  assert.equal((await get('?categoria=Política')).status, 400);
  assert.deepEqual((await (await get('?categoria=Ceará')).json()).posts.map((p) => p.id), ['b']);
});

test('feed: lista de categorias cai para a fixa se o Firestore falhar ao listar', async () => {
  const { get, fs } = makeFeed(FEED_DOCS);
  fs.list = async () => { throw new Error('x'); };
  assert.deepEqual((await (await get('?categoria=Ceará')).json()).posts.map((p) => p.id), ['b']);
});

test('sitemap.xml: usa as categorias dinâmicas e ignora a inativa', async () => {
  const { get } = make(CAT_DOCS);
  const xml = await (await get('/sitemap.xml')).text();
  assert.match(xml, /\/categoria\/fortaleza<\/loc>/);
  assert.match(xml, /\/categoria\/politica<\/loc>/);
  assert.equal(xml.includes('/categoria/velha'), false);
  assert.equal(xml.includes('/categoria/horizonte'), false); // fora da lista dinâmica
});
// ── Ranking público Top 10 ─────────────────────────────────────────────────
function makeRanking(docs, { cache = null } = {}) {
  const fs = fakeFirestore(docs);
  const queries = [];
  fs.queryRecent = async (col, opts) => {
    queries.push([col, opts]);
    const rows = [...fs.docs.keys()].filter((p) => p.startsWith(`${col}/`)).map((p) => ({ id: p.split('/')[1], ...fs.docs.get(p) }));
    const key = opts.orderBy;
    rows.sort((a, b) => ((b[key] ?? 0) > (a[key] ?? 0) ? 1 : -1));
    return rows.slice(0, opts.limit);
  };
  const store = new Map();
  const getCache = cache ? () => ({ match: async (r) => store.get(r.url)?.clone(), put: async (r, res) => { store.set(r.url, res); } }) : () => null;
  const handler = createPortalHandler({ fs, env: {}, getCache, fetchOrigin: async () => new Response(TEMPLATE, { headers: { 'content-type': 'text/html' } }) });
  const get = () => handler(new Request('https://horizontenews.app.br/portal-ranking.json'), '/portal-ranking.json');
  return { fs, queries, get };
}
const RANK_DOCS = {
  'users_xp/u1': { displayName: 'Ana', username: 'ana', level: 12, totalXp: 5000, photoUrl: 'https://img.x/a.jpg', equippedPetId: 'pet_12' },
  'users_xp/u2': { displayName: 'Bruno', username: 'bruno', level: 10, totalXp: 4000, photoUrl: '' },
  'users_xp/u3': { displayName: '', username: 'carla', level: 9, totalXp: 3000 },
  'users_xp/u4': { displayName: 'Davi', username: 'davi', totalXp: 2000, photoUrl: 'https://img.x/d.jpg' },
  'users_xp/admin': { displayName: 'Admin', username: 'admin', level: 30, totalXp: 99999, hiddenFromRanking: true },
  'users_xp/secreto': {
    displayName: 'Secreto', username: 'secreto', level: 5, totalXp: 950, photoUrl: '',
    email: 'secreto@x.com', achievements: ['a'], stats: { articlesRead: 99 },
    premiumTier: 'ultra', adminOverrideActive: true, checkinStreak: 30,
  },
};

test('rankingItem: projeta só os campos públicos, com fallback de nível e XP', () => {
  assert.deepEqual(rankingItem(RANK_DOCS['users_xp/u1'], 1),
    { pos: 1, displayName: 'Ana', username: 'ana', level: 12, totalXp: 5000, photoUrl: 'https://img.x/a.jpg', equippedPetId: 'pet_12', equippedPremiumAvatarId: '' });
  assert.deepEqual(rankingItem(RANK_DOCS['users_xp/u4'], 4),
    { pos: 4, displayName: 'Davi', username: 'davi', level: null, totalXp: 2000, photoUrl: 'https://img.x/d.jpg', equippedPetId: '', equippedPremiumAvatarId: '' });
  assert.deepEqual(rankingItem({ displayName: '  ', username: 'x', totalXp: 'muito' }, 2),
    { pos: 2, displayName: '', username: 'x', level: null, totalXp: 0, photoUrl: '', equippedPetId: '', equippedPremiumAvatarId: '' });
});

test('rankingItem: avatar Premium só com assinatura ativa (tier + validade)', () => {
  const now = Date.now();
  const base = { displayName: 'P', username: 'p', totalXp: 100, equippedPremiumAvatarId: 'premium_nova_aurora' };
  assert.equal(rankingItem({ ...base, premiumTier: 'ultra' }, 1, now).equippedPremiumAvatarId, 'premium_nova_aurora');
  assert.equal(rankingItem({ ...base, premiumTier: 'pro', premiumExpiresAt: new Date(now + 86400000) }, 1, now).equippedPremiumAvatarId, 'premium_nova_aurora');
  assert.equal(rankingItem({ ...base, premiumTier: 'ultra', premiumExpiresAt: new Date(now - 1000) }, 1, now).equippedPremiumAvatarId, '');
  assert.equal(rankingItem({ ...base, premiumTier: 'ultra', premiumExpiresAt: { seconds: Math.floor((now - 1000) / 1000) } }, 1, now).equippedPremiumAvatarId, '');
  assert.equal(rankingItem({ ...base }, 1, now).equippedPremiumAvatarId, '');
  assert.equal(rankingItem({ ...base, premiumTier: 'none' }, 1, now).equippedPremiumAvatarId, '');
});

test('ranking: Top 10 por XP desc, ocultos fora, sem vazar uid/e-mail/stats/Premium', async () => {
  const docs = { ...RANK_DOCS };
  for (let i = 5; i <= 12; i++) docs[`users_xp/extra${i}`] = { displayName: `E${i}`, username: `e${i}`, level: 1, totalXp: 100 * i };
  const { get, queries } = makeRanking(docs);
  const res = await get();
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /application\/json/);
  assert.match(res.headers.get('cache-control'), /s-maxage=300/);
  const { ranking } = await res.json();
  assert.equal(ranking.length, 10); // Top 10, mesmo com 12 visíveis + 1 oculto
  assert.deepEqual(ranking.map((r) => r.pos), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.deepEqual(ranking.map((r) => r.username), ['ana', 'bruno', 'carla', 'davi', 'e12', 'e11', 'e10', 'secreto', 'e9', 'e8']);
  assert.equal(ranking.some((r) => r.username === 'admin'), false); // oculto fora
  assert.equal(JSON.stringify(ranking).includes('secreto@x.com'), false);
  assert.equal(JSON.stringify(ranking).includes('achievements'), false);
  assert.equal(JSON.stringify(ranking).includes('ultra'), false);
  assert.equal(JSON.stringify(ranking).includes('u1'), false); // uid não vaza
  assert.deepEqual(Object.keys(ranking[0]).sort(), ['displayName', 'equippedPetId', 'equippedPremiumAvatarId', 'level', 'photoUrl', 'pos', 'totalXp', 'username']);
  assert.deepEqual(queries.at(-1), ['users_xp', { orderBy: 'totalXp', limit: 120 }]);
});

test('ranking: vazio devolve lista vazia (200); Firestore fora do ar = 503 sem cache', async () => {
  const empty = await (await makeRanking({}).get()).json();
  assert.deepEqual(empty, { ranking: [] });
  const { get, fs } = makeRanking(RANK_DOCS);
  fs.queryRecent = async () => { throw new Error('x'); };
  const res = await get();
  assert.equal(res.status, 503);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await res.json(), { error: 'indisponivel' });
});

test('ranking: segunda chamada vem do cache (0 leituras)', async () => {
  const { get, queries } = makeRanking(RANK_DOCS, { cache: true });
  await get(); await get();
  assert.equal(queries.length, 1);
});

// ── Pré-render de home e categorias ─────────────────────────────────────────
function makeList(docs, { cache = null } = {}) {
  const fs = fakeFirestore(docs);
  const queries = [];
  fs.queryRecent = async (col, opts) => {
    queries.push([col, opts]);
    let rows = [...fs.docs.keys()].filter((p) => p.startsWith(`${col}/`)).map((p) => ({ id: p.split('/')[1], ...fs.docs.get(p) }));
    for (const [f, v] of opts.where || []) rows = rows.filter((d) => d[f] === v);
    if (opts.before) rows = rows.filter((d) => d.publicadoEm < opts.before);
    const key = opts.orderBy; rows.sort((a, b) => (b[key] > a[key] ? 1 : -1));
    return rows.slice(0, opts.limit);
  };
  const store = new Map();
  const getCache = cache ? () => ({ match: async (r) => store.get(r.url)?.clone(), put: async (r, res) => { store.set(r.url, res); } }) : () => null;
  const handler = createPortalHandler({ fs, env: {}, getCache, fetchOrigin: async () => new Response(TEMPLATE, { headers: { 'content-type': 'text/html' } }) });
  // A raiz chega com path '' (index.js tira a barra final de '/').
  const get = (path, method = 'GET') => handler(new Request(`https://horizontenews.app.br${path === '' ? '/' : path}`, { method }), path);
  return { fs, queries, get };
}
const ldOf = (html) => JSON.parse(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/.exec(html)[1]);

test('home: title, canonical, OG/Twitter, JSON-LD e a lista de notícias no HTML', async () => {
  const { get } = makeList(FEED_DOCS);
  const res = await get('');
  const html = await res.text();
  assert.equal(res.status, 200);
  assert.match(html, /<title>Horizonte News — Notícias de Horizonte, Pacajus, Itaitinga, Chorozinho e Ceará<\/title>/);
  assert.equal((html.match(/<title>/g) || []).length, 1);
  assert.match(html, /<link rel="canonical" href="https:\/\/horizontenews\.app\.br\/" \/>/);
  assert.match(html, /og:image" content="https:\/\/horizontenews\.app\.br\/noticia\/icon\.png"/);
  assert.match(html, /name="twitter:image" content="https:\/\/horizontenews\.app\.br\/noticia\/icon\.png"/);
  assert.match(html, /name="robots" content="index,follow,max-image-preview:large"/);
  assert.match(html, /<script id="jsonld" type="application\/ld\+json">/); // mesmo id do cliente: setMeta() remove este bloco antes de injetar o seu
  const ld = ldOf(html);
  assert.equal(ld['@graph'][0]['@type'], 'WebSite');
  assert.match(ld['@graph'][0].potentialAction.target, /\/busca\?q=/);
  assert.equal(ld['@graph'][1]['@type'], 'NewsMediaOrganization');
  assert.match(html, /<h1 class="page-title">Últimas notícias<\/h1>/);
  assert.match(html, new RegExp(`/materia/a/${slugify('A')}`));
  assert.match(html, new RegExp(`/materia/b/${slugify('B')}`));
  assert.equal(html.includes('/materia/c/'), false); // rascunho fora
  assert.equal(html.includes('<b>'), false); // título escapado/limpo
  assert.match(html, /Mais acessadas/);
  assert.ok(html.indexOf('/materia/a/') < html.indexOf('/materia/d/')); // 90 views antes de 50
  assert.match(res.headers.get('cache-control'), /s-maxage=300/);
});

test('categoria: title, canonical, BreadcrumbList e só as notícias dela', async () => {
  const { get } = makeList(FEED_DOCS);
  const res = await get('/categoria/pacajus');
  const html = await res.text();
  assert.equal(res.status, 200);
  assert.match(html, /<title>Pacajus \| Horizonte News<\/title>/);
  assert.match(html, /<link rel="canonical" href="https:\/\/horizontenews\.app\.br\/categoria\/pacajus" \/>/);
  const ld = ldOf(html);
  assert.equal(ld['@type'], 'BreadcrumbList');
  assert.deepEqual(ld.itemListElement.map((i) => i.name), ['Início', 'Pacajus']);
  assert.match(html, /<h1 class="page-title">Pacajus<\/h1>/);
  assert.match(html, new RegExp(`/materia/a/${slugify('A')}`));
  assert.match(html, new RegExp(`/materia/d/${slugify('D')}`));
  assert.equal(html.includes('/materia/b/'), false); // Ceará não é Pacajus
  assert.match(res.headers.get('cache-control'), /s-maxage=300/);
});

test('categoria: lista dinâmica (coleção categories) e estado vazio com 200', async () => {
  const { get } = makeList(CAT_DOCS);
  const res = await get('/categoria/fortaleza');
  const html = await res.text();
  assert.equal(res.status, 200);
  assert.match(html, /<title>Fortaleza \| Horizonte News<\/title>/);
  assert.match(html, /\/materia\/f1\//);
  // Sem docs na coleção, a lista fixa vale: 'Mundo' existe, mas não tem
  // notícias — 200 com o estado vazio do portal, não 404.
  const empty = await makeList(FEED_DOCS).get('/categoria/mundo');
  assert.equal(empty.status, 200);
  assert.match(await empty.text(), /Nenhuma notícia nesta categoria/);
});

test('categoria: slug desconhecido, sem slug e com segmento extra = 404 com noindex', async () => {
  const { get } = makeList(FEED_DOCS);
  for (const p of ['/categoria/inventada', '/categoria', '/categoria/pacajus/extra']) {
    const res = await get(p);
    const html = await res.text();
    assert.equal(res.status, 404, p);
    assert.match(html, /name="robots" content="noindex,follow"/);
    assert.equal(html.includes('Prefeitura'), false);
  }
});

test('home/categoria: Firestore fora do ar entrega o portal normal (200)', async () => {
  const { get, fs } = makeList(FEED_DOCS);
  fs.queryRecent = async () => { throw new Error('boom'); };
  for (const p of ['', '/categoria/pacajus']) {
    const res = await get(p);
    assert.equal(res.status, 200, p || 'home');
    const html = await res.text();
    assert.match(html, /id="app"/);
    assert.equal(html.includes('page-title'), false); // template cru, sem lista injetada
    assert.equal(res.headers.get('cache-control'), 'no-store');
  }
});

test('home/categoria: segunda chamada vem do cache (0 leituras)', async () => {
  const { get, queries } = makeList(FEED_DOCS, { cache: true });
  await get(''); await get(''); await get('/categoria/pacajus'); await get('/categoria/pacajus');
  assert.equal(queries.length, 3); // home: feed + mais; categoria: feed
});

test('createApp: GET na raiz e na categoria responde 200 pelo portal', async () => {
  const { get } = makeList(FEED_DOCS);
  const app = createApp({ env: {}, verifyIdToken: async () => ({}), notify: {}, billing: {}, portal: (req, path) => get(path, req.method) });
  assert.equal((await app(new Request('https://x.test/'))).status, 200);
  assert.equal((await app(new Request('https://x.test/categoria/pacajus'))).status, 200);
  assert.equal((await app(new Request('https://x.test/categoria/inventada'))).status, 404);
});

test('home/categoria/matéria pré-renderizada: CSP + HSTS nos cabeçalhos', async () => {
  const { get } = makeList(FEED_DOCS);
  for (const p of ['', '/categoria/pacajus']) {
    const res = await get(p);
    assert.equal(res.status, 200, p || 'home');
    const csp = res.headers.get('content-security-policy') || '';
    const scriptSrc = /script-src ([^;]+)/.exec(csp)?.[1] || '';
    assert.match(scriptSrc, /'self'/);
    assert.match(scriptSrc, /https:\/\/www\.gstatic\.com/);
    assert.equal(scriptSrc.includes('unsafe-inline'), false); // portal não tem script inline
    assert.match(csp, /style-src 'self' 'unsafe-inline'/); // atributos style="" do portal
    // frame-src libera o iframe de ajuda do Firebase Auth (login com Google,
    // 2026-12-11): 'self' (authDomain do próprio domínio) + firebaseapp.com
    // (páginas em cache com o authDomain antigo); YouTube continua liberado.
    assert.match(csp, /frame-src 'self' https:\/\/\*\.firebaseapp\.com https:\/\/content\.googleapis\.com https:\/\/www\.youtube\.com/);
    assert.equal(res.headers.get('strict-transport-security'), 'max-age=31536000');
  }
  const { get: getPost } = make();
  const resPost = await getPost(`/materia/abc123/${SLUG}`);
  assert.equal(resPost.status, 200);
  assert.match(resPost.headers.get('content-security-policy') || '', /script-src 'self'/);
  assert.equal(resPost.headers.get('strict-transport-security'), 'max-age=31536000');
});

test('pré-render da home: selo de play só no item com vídeo e com capa', async () => {
  const { get } = makeList(FEED_DOCS);
  const html = await (await get('')).text();
  // 'b' tem videoUrl + capa → 1 selo play--sm; 'a' e 'd' não têm vídeo.
  assert.equal((html.match(/class="play play--sm"/g) || []).length, 1);
  assert.match(html, /\/materia\/b\//);
});

test('pré-render da home: banner de plantão quando há notícia urgente entre as 12', async () => {
  const docs = {
    ...FEED_DOCS,
    'noticias/u': { ...POST, titulo: 'Urgente agora', publicadoEm: D(21), categoria: 'Urgente' },
  };
  const { get } = makeList(docs);
  const html = await (await get('')).text();
  assert.match(html, /class="breaking-banner"/);
  assert.match(html, /PLANTÃO · URGENTE/);
  assert.match(html, /Urgente agora/);
  assert.match(html, /\/materia\/u\//);
});

test('pré-render da home: sem notícia urgente, sem banner de plantão', async () => {
  const { get } = makeList(FEED_DOCS);
  const html = await (await get('')).text();
  assert.equal(html.includes('breaking-banner'), false);
});

test('findUrgentPost/isXpEventActive (Worker): mesmas regras do portal', () => {
  const posts = [{ categoria: 'Horizonte' }, { categoria: 'Plantão' }, { categoria: 'Urgente' }];
  assert.equal(findUrgentPost(posts).categoria, 'Plantão');
  assert.equal(findUrgentPost([{ categoria: 'plantao' }]), null); // sem acento não casa
  assert.equal(findUrgentPost([]), null);
  const now = Date.parse('2026-12-06T12:00:00Z');
  assert.equal(isXpEventActive({ xpEventEnabled: true, xpEventMultiplier: 3, xpEventStartsAt: new Date('2026-12-06T00:00:00Z'), xpEventEndsAt: new Date('2026-12-07T00:00:00Z') }, now), true);
  assert.equal(isXpEventActive({ xpEventEnabled: false }, now), false);
  assert.equal(isXpEventActive({ xpEventEnabled: true, xpEventEndsAt: new Date('2026-12-06T00:00:00Z') }, now), false);
  assert.equal(xpEventConfig({ xpEventMultiplier: 9 }).multiplier, 3);
});

test('renderHomePage: banner de evento de XP quando ativo; some quando desligado', () => {
  const posts = [{ id: 'a', titulo: 'A', categoria: 'Pacajus', publicadoEm: new Date('2026-12-05T20:00:00Z') }];
  const nowMs = Date.parse('2026-12-06T12:00:00Z');
  const active = renderHomePage({ template: TEMPLATE, posts, host: 'horizontenews.app.br', xpEvent: { xpEventEnabled: true, xpEventMultiplier: 2, xpEventStartsAt: new Date('2026-12-06T00:00:00Z'), xpEventEndsAt: new Date('2026-12-07T00:00:00Z') }, nowMs });
  assert.match(active, /class="xp-event-banner"/);
  assert.match(active, /XP EM DOBRO ATIVO!/);
  assert.match(active, /ganhar 2x XP — até /); // texto do "até" depende do fuso local (hoje/amanhã/meia-noite)
  const off = renderHomePage({ template: TEMPLATE, posts, host: 'horizontenews.app.br', xpEvent: { xpEventEnabled: false }, nowMs });
  assert.equal(off.includes('xp-event-banner'), false);
  const urgent = renderHomePage({ template: TEMPLATE, posts: [{ id: 'u', titulo: 'U', categoria: 'Urgente', publicadoEm: new Date('2026-12-06T10:00:00Z') }], host: 'horizontenews.app.br', nowMs });
  assert.match(urgent, /class="breaking-banner"/);
});

test('pré-render da categoria: selo de play só no card com vídeo e com capa', async () => {
  const { get } = makeList(FEED_DOCS);
  const html = await (await get('/categoria/ceara')).text();
  assert.equal((html.match(/class="play"/g) || []).length, 1);
});

test('videoThumb: quadro do vídeo Cloudinary (so_1 + .jpg), resto vazio', () => {
  assert.equal(videoThumb('https://res.cloudinary.com/d/video/upload/v1/e.mp4'), 'https://res.cloudinary.com/d/video/upload/so_1/v1/e.jpg');
  assert.equal(videoThumb('https://res.cloudinary.com/d/video/upload/v1/e.mp4?x=1'), 'https://res.cloudinary.com/d/video/upload/so_1/v1/e.jpg');
  assert.equal(videoThumb('https://res.cloudinary.com/d/video/upload/vc_h264/v1/e.mp4', 5), 'https://res.cloudinary.com/d/video/upload/so_5/vc_h264/v1/e.jpg');
  assert.equal(videoThumb(''), '');
  assert.equal(videoThumb('https://example.com/video/upload/v1/e.mp4'), '');
  assert.equal(videoThumb('https://res.cloudinary.com/d/image/upload/v1/e.jpg'), '');
  assert.equal(videoThumb('https://res.cloudinary.com/d/video/upload/v1/e'), 'https://res.cloudinary.com/d/video/upload/so_1/v1/e.jpg');
});

test('feed: post só com vídeo usa a thumb do vídeo como capa; sem vídeo e sem capa, capa vazia', async () => {
  const docs = {
    ...FEED_DOCS,
    'noticias/e': { ...POST, titulo: 'E', publicadoEm: D(16), categoria: 'Ceará', capaUrl: '', videoUrl: 'https://res.cloudinary.com/d/video/upload/v1/e.mp4' },
    'noticias/f': { ...POST, titulo: 'F', publicadoEm: D(15), capaUrl: '', videoUrl: '' },
  };
  const { get } = makeFeed(docs);
  const { posts } = await (await get('?tipo=feed&limit=10')).json();
  const e = posts.find((p) => p.titulo === 'E');
  assert.equal(e.capaUrl, 'https://res.cloudinary.com/d/video/upload/so_1/v1/e.jpg');
  assert.equal(e.videoUrl, 'https://res.cloudinary.com/d/video/upload/v1/e.mp4');
  const f = posts.find((p) => p.titulo === 'F');
  assert.equal(f.capaUrl, '');
  assert.equal(f.videoUrl, '');
  const b = posts.find((p) => p.titulo === 'B');
  assert.equal(b.capaUrl, 'https://res.cloudinary.com/demo/image/upload/v1/pasta/capa.jpg'); // capa própria mantida
});

test('pré-render: post só com vídeo ganha thumb + selo de play; sem vídeo e sem capa, sem imagem e sem selo', async () => {
  const docs = {
    ...FEED_DOCS,
    'noticias/e': { ...POST, titulo: 'E', publicadoEm: D(16), categoria: 'Ceará', capaUrl: '', videoUrl: 'https://res.cloudinary.com/d/video/upload/v1/e.mp4' },
    'noticias/f': { ...POST, titulo: 'F', publicadoEm: D(15), capaUrl: '', videoUrl: '' },
  };
  const { get } = makeList(docs);
  const home = await (await get('')).text();
  // 'b' (vídeo + capa) e 'e' (só vídeo) têm selo; 'a' e 'd' têm capa sem vídeo.
  assert.equal((home.match(/class="play play--sm"/g) || []).length, 2);
  assert.match(home, /\/materia\/e\//);
  assert.match(home, /src="https:\/\/res\.cloudinary\.com\/d\/video\/upload\/so_1\/v1\/e\.jpg"/);
  assert.equal((home.match(/class="row__img"/g) || []).length, 4); // a, b, d, e — 'f' não tem imagem
  const cat = await (await get('/categoria/ceara')).text();
  assert.equal((cat.match(/class="play"/g) || []).length, 2); // 'b' e 'e'
  assert.match(cat, /src="https:\/\/res\.cloudinary\.com\/d\/video\/upload\/so_1\/v1\/e\.jpg"/);
});
