// Selo de play nos vídeos do portal — igual ao app (play_arrow_rounded quando
// post.videoUrl não está vazio). card() já tinha; faltava no carrossel de
// destaques, nas linhas de notícias, nas mais lidas, nos favoritos e no
// pré-render do Worker (home e categorias).
// Rodar: TZ=America/Fortaleza node --test tests/portal/video-badge.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { heroSlide, card, row } from '../../public/portal/js/render.js';
import { mostReadTileHtml } from '../../public/portal/js/mostread.js';
import { postSnapshot } from '../../public/portal/js/favorites.js';
import { renderHomePage, renderCategoryPage } from '../../cloudflare/horizonte-worker/src/portal.js';

const css = fs.readFileSync(new URL('../../public/portal/css/portal.css', import.meta.url), 'utf8');

const base = {
  id: 'v1', title: 'Chuva em Horizonte', category: 'Horizonte',
  cover: 'https://exemplo.com/c.jpg', publishedAt: '2026-12-09T10:00:00-03:00',
  summary: 'Resumo.',
};
const videoPost = { ...base, video: 'https://res.cloudinary.com/d/video/upload/v1/x.mp4' };
const photoPost = { ...base, id: 'p1', video: '' };
const noVideoPost = { ...base, id: 'p2', video: undefined };

test('heroSlide: selo play--hero só quando há vídeo', () => {
  assert.match(heroSlide(videoPost, 0), /class="play play--hero"/);
  assert.equal(heroSlide(photoPost, 0).includes('play'), false);
  assert.equal(heroSlide(noVideoPost, 0).includes('play'), false);
});

test('row: selo play--sm só quando há vídeo', () => {
  assert.match(row(videoPost), /class="play play--sm"/);
  assert.equal(row(photoPost).includes('play'), false);
  assert.equal(row(noVideoPost).includes('play'), false);
});

test('card: selo .play mantido só quando há vídeo (regressão)', () => {
  assert.match(card(videoPost), /class="play"/);
  assert.equal(card(photoPost).includes('play'), false);
});

test('mostReadTileHtml: selo play--sm só quando há vídeo', () => {
  assert.match(mostReadTileHtml({ post: videoPost, views: 10, comments: 0 }, 1), /class="play play--sm"/);
  assert.equal(mostReadTileHtml({ post: photoPost, views: 10, comments: 0 }, 1).includes('play'), false);
});

test('postSnapshot: preserva o campo video (favoritos mostram o selo)', () => {
  assert.equal(postSnapshot(videoPost).video, videoPost.video);
  assert.equal(postSnapshot(photoPost).video, '');
  assert.equal(postSnapshot(noVideoPost).video, '');
});

test('CSS: .play--hero e .play--sm centralizados; .row__img com position:relative', () => {
  assert.match(css, /\.play--hero\{top:0;right:0;bottom:0;left:0;margin:auto;width:56px/);
  assert.match(css, /\.play--sm\{top:0;right:0;bottom:0;left:0;margin:auto;width:26px/);
  assert.match(css, /\.row__img\{position:relative;/);
});

// ── Pré-render do Worker ────────────────────────────────────────────────────
const TEMPLATE = '<!DOCTYPE html><html lang="pt-BR"><head><title>x</title></head><body><main id="app" tabindex="-1"></main></body></html>';
const D = (h) => new Date(`2026-12-05T${h}:00:00Z`);
const homePosts = [
  { id: 'a', titulo: 'A', categoria: 'Pacajus', capaUrl: 'https://exemplo.com/a.jpg', publicadoEm: D('20'), videoUrl: '' },
  { id: 'b', titulo: 'B', categoria: 'Ceará', capaUrl: 'https://exemplo.com/b.jpg', publicadoEm: D('19'), videoUrl: 'https://res.cloudinary.com/d/video/upload/v1/b.mp4' },
  { id: 'c', titulo: 'C', categoria: 'Ceará', capaUrl: '', publicadoEm: D('18'), videoUrl: 'https://res.cloudinary.com/d/video/upload/v1/c.mp4' },
];

test('pré-render da home: selo só no item com vídeo e com capa', () => {
  const html = renderHomePage({ template: TEMPLATE, posts: homePosts, mostRead: [], host: 'horizontenews.app.br' });
  // 'b' tem vídeo + capa → 1 selo; 'a' não tem vídeo; 'c' tem vídeo mas não tem capa (sem thumb).
  assert.equal((html.match(/class="play play--sm"/g) || []).length, 1);
  assert.match(html, /materia\/b\//);
});

test('pré-render da categoria: selo .play só no card com vídeo e com capa', () => {
  const html = renderCategoryPage({ template: TEMPLATE, name: 'Ceará', slug: 'ceara', posts: homePosts, host: 'horizontenews.app.br' });
  assert.equal((html.match(/class="play"/g) || []).length, 1);
});

test('pré-render: videoUrl só com espaços não conta como vídeo', () => {
  const posts = [{ ...homePosts[1], videoUrl: '   ' }];
  const html = renderHomePage({ template: TEMPLATE, posts, mostRead: [], host: 'horizontenews.app.br' });
  assert.equal(html.includes('class="play'), false);
});
