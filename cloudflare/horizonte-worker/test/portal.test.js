import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/index.js';
import { createPortalHandler, renderSitemap, renderNewsSitemap, contentToParagraphs, slugify } from '../src/portal.js';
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
  const ld = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)[1]);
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