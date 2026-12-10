// Testes da página Mais Lidas do portal (Etapa 5 — paridade site↔app).
// Rodar:  TZ=America/Fortaleza node --test tests/portal/mostread.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  MEDAL_COLORS, formatViews, mostReadModel, mostReadTileHtml,
  MOSTREAD_CSS, mountMostReadPage,
} from '../../public/portal/js/mostread.js';

const mostreadJs = fs.readFileSync(new URL('../../public/portal/js/mostread.js', import.meta.url), 'utf8');
const apiJs = fs.readFileSync(new URL('../../public/portal/js/api.js', import.meta.url), 'utf8');

const post = (id, title, category = 'Horizonte') => ({
  id, title, category, cover: `https://img/${id}.jpg`, status: 'publicado',
});

// ── formatViews ─────────────────────────────────────────────────────────────
test('formatViews: pt-BR com separador de milhar', () => {
  assert.equal(formatViews(0), '0');
  assert.equal(formatViews(1), '1');
  assert.equal(formatViews(999), '999');
  assert.equal(formatViews(1234), '1.234');
  assert.equal(formatViews(1000000), '1.000.000');
  assert.equal(formatViews(-5), '0');
  assert.equal(formatViews('42'), '42');
  assert.equal(formatViews(null), '0');
  assert.equal(formatViews(12.9), '12');
});

// ── mostReadModel ───────────────────────────────────────────────────────────
test('mostReadModel: ordena por views desc, position 1..N e medalhas do Top 3', () => {
  assert.deepEqual(MEDAL_COLORS, ['#FFD700', '#B0BEC5', '#CD7F32']);
  const m = mostReadModel([
    { post: post('b', 'B'), views: 50 },
    { post: post('a', 'A'), views: 300 },
    { post: post('c', 'C'), views: 120 },
    { post: post('d', 'D'), views: 5 },
  ]);
  assert.deepEqual(m.map((x) => x.post.id), ['a', 'c', 'b', 'd']);
  assert.deepEqual(m.map((x) => x.position), [1, 2, 3, 4]);
  assert.deepEqual(m.map((x) => x.medal), ['#FFD700', '#B0BEC5', '#CD7F32', null]);
  assert.deepEqual(m.map((x) => x.views), [300, 120, 50, 5]);
});

test('mostReadModel: empate mantém a ordem de entrada (estável, sem pular posição)', () => {
  const m = mostReadModel([
    { post: post('x', 'X'), views: 100 },
    { post: post('y', 'Y'), views: 100 },
    { post: post('z', 'Z'), views: 100 },
  ]);
  assert.deepEqual(m.map((x) => x.post.id), ['x', 'y', 'z']);
  assert.deepEqual(m.map((x) => x.position), [1, 2, 3]);
  assert.deepEqual(m.map((x) => x.medal), ['#FFD700', '#B0BEC5', '#CD7F32']);
});

test('mostReadModel: entrada vazia, nula e posts inválidos', () => {
  assert.deepEqual(mostReadModel([]), []);
  assert.deepEqual(mostReadModel(null), []);
  assert.deepEqual(mostReadModel(undefined), []);
  const m = mostReadModel([{ post: null, views: 9 }, { post: post('ok', 'OK'), views: 1 }]);
  assert.equal(m.length, 1);
  assert.equal(m[0].post.id, 'ok');
  assert.equal(m[0].position, 1);
  assert.equal(m[0].medal, '#FFD700');
  // Views ausentes/negativas viram 0; comments passam intactos.
  const m2 = mostReadModel([{ post: post('a', 'A'), views: undefined, comments: 7 }]);
  assert.equal(m2[0].views, 0);
  assert.equal(m2[0].comments, 7);
});

// ── mostReadTileHtml ────────────────────────────────────────────────────────
test('mostReadTileHtml: coroa no 1º, selo, título, categoria, views e comentários', () => {
  const html = mostReadTileHtml({ post: post('p1', 'Grande notícia'), views: 1234, comments: 12 }, 1);
  assert.match(html, /mr__badge--crown/);
  assert.match(html, /<svg[^>]*viewBox="0 0 24 24"/); // coroa vetorial, sem emoji
  assert.equal(html.includes('🏆'), false);
  assert.match(html, /--medal:#FFD700/);
  assert.match(html, /Grande notícia/);
  assert.match(html, /Horizonte/);
  assert.match(html, /1\.234 visualizações/);
  assert.match(html, /12 comentários/);
  assert.match(html, /href="\/materia\/p1\/grande-noticia"/);
  assert.match(html, /data-post-id="p1"/);
  assert.match(html, /data-comments-for="p1"/);

  const html2 = mostReadTileHtml({ post: post('p2', 'Outra'), views: 800, comments: 3 }, 2);
  assert.equal(html2.includes('mr__badge--crown'), false);
  assert.match(html2, />2</); // selo com o número
  assert.match(html2, /--medal:#B0BEC5/);
  assert.match(html2, /800 visualizações/);
  assert.match(html2, /3 comentários/);

  const html4 = mostReadTileHtml({ post: post('p4', 'Quarta'), views: 10 }, 4);
  assert.equal(html4.includes('--medal'), false);
  assert.match(html4, />4</);
  assert.match(html4, /10 visualizações/);
  assert.equal(html4.includes('comentários'), false); // sem contagem ainda: só views
});

test('mostReadTileHtml: escapa título/categoria e singular de view/comentário', () => {
  const html = mostReadTileHtml({
    post: post('p9', '<script>alert(1)</script>', 'Política & Cia'), views: 1, comments: 1,
  }, 5);
  assert.equal(html.includes('<script>'), false);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /Política &amp; Cia/);
  assert.match(html, /1 visualização/);
  assert.match(html, /1 comentário/);
  assert.equal(html.includes('1 visualizações'), false);
  assert.equal(html.includes('1 comentários'), false);
});

test('mostReadTileHtml: sem capa, mostra placeholder (nunca área vazia)', () => {
  const p = post('p0', 'Sem capa');
  p.cover = '';
  const html = mostReadTileHtml({ post: p, views: 2 }, 3);
  assert.match(html, /mr__thumb--empty/);
  assert.match(html, /--medal:#CD7F32/);
});

// ── Fiação (fonte) ──────────────────────────────────────────────────────────
test('api.js: fetchMostReadWithViews usa o caminho REST (post_views + batchGet), sem Worker', () => {
  assert.match(apiJs, /export async function fetchMostReadWithViews\(limit = 20\)/);
  assert.match(apiJs, /collection: 'post_views'[\s\S]*?orderBy: 'totalViews'/);
  assert.match(apiJs, /:batchGet/);
  assert.match(apiJs, /status === PUBLISHED/);
  // Dentro da nova função não há viaWorker (o Worker só devolve 6, sem views).
  const fn = apiJs.slice(apiJs.indexOf('fetchMostReadWithViews'));
  assert.equal(fn.slice(0, fn.indexOf('Top 10 público')).includes('viaWorker'), false);
});

test('mostread.js: busca 20, comentários progressivos via SDK, estado vazio', () => {
  assert.match(mostreadJs, /fetchMostReadWithViews\(20\)/);
  assert.match(mostreadJs, /sdkHandles\(\)/);
  // Contagem igual à do app: raízes + Σ repliesCount (getDocs, não só o count).
  assert.match(mostreadJs, /getDocs\(/);
  assert.match(mostreadJs, /repliesCount/);
  assert.match(mostreadJs, /comments', postId, 'postComments/);
  assert.match(mostreadJs, /Ainda não há leituras suficientes/);
  assert.match(mostreadJs, /Não foi possível carregar as mais lidas/);
  assert.match(mostreadJs, /data-retry/);
  assert.match(mostreadJs, /Mais Lidas/);
});

test('mostread.js: CSS exportado e injetado com id mostread-css; mount devolve cleanup', () => {
  assert.equal(typeof MOSTREAD_CSS, 'string');
  assert.match(MOSTREAD_CSS, /\.mr__badge/);
  assert.match(MOSTREAD_CSS, /\.mr__list/);
  assert.match(mostreadJs, /style\.id = 'mostread-css'/);
  assert.match(mostreadJs, /getElementById\('mostread-css'\)/);
  assert.equal(typeof mountMostReadPage, 'function');
});
