// Testes dos favoritos locais do portal (Etapa 5 — paridade site↔app).
// Espelham lib/services/favorites_service.dart (SharedPreferences →
// localStorage 'hn:favorites') e lib/screens/favorites_screen.dart.
// Rodar:  TZ=America/Fortaleza node --test tests/portal/favorites.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FAVORITES_KEY, SUMMARY_MAX,
  loadFavorites, saveFavorites, isFavorite, toggleFavorite,
  favoritesCount, postSnapshot,
  favoriteButtonHtml, paintFavoriteButtons, toggleFavoriteForPost,
  mountFavoritesPage, ensureFavoritesCss, FAVORITES_CSS,
} from '../../public/portal/js/favorites.js';

/** Storage falso em memória (nunca o localStorage real). */
const memStorage = () => {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
};

const post = (over = {}) => ({
  id: 'n1',
  title: '  Chuva forte em Horizonte  ',
  summary: 'Resumo da matéria.',
  category: 'Horizonte',
  cover: 'https://exemplo.com/capa.jpg',
  publishedAt: '2026-12-09T10:00:00-03:00',
  author: 'Redação',
  ...over,
});

// ── Snapshot ────────────────────────────────────────────────────────────────
test('postSnapshot: recorta só os campos do snapshot, apara strings e limita o resumo a 200 chars', () => {
  const snap = postSnapshot(post({
    summary: `  ${'x'.repeat(250)}  `,
    content: 'CONTEÚDO INTEGRAL — nunca vai para o snapshot',
    video: 'https://exemplo.com/v.mp4',
    words: ['a', 'b'],
    status: 'publicado',
  }));
  assert.deepEqual(Object.keys(snap).sort(),
    ['author', 'category', 'cover', 'id', 'publishedAt', 'summary', 'title', 'video']);
  assert.equal(snap.title, 'Chuva forte em Horizonte');
  assert.equal(snap.summary.length, SUMMARY_MAX);
  assert.equal(SUMMARY_MAX, 200);
  assert.equal('content' in snap, false);
  assert.equal(snap.video, 'https://exemplo.com/v.mp4');
  assert.equal('words' in snap, false);
});

test('postSnapshot: sem id devolve null; campos ausentes viram string vazia', () => {
  assert.equal(postSnapshot({ title: 'Sem id' }), null);
  assert.equal(postSnapshot(null), null);
  assert.equal(postSnapshot({}), null);
  assert.deepEqual(postSnapshot({ id: '  n9 ' }),
    { id: 'n9', title: '', summary: '', category: '', cover: '', publishedAt: '', author: '', video: '' });
});

// ── Carga e gravação ────────────────────────────────────────────────────────
test('loadFavorites/saveFavorites: ida e volta pelo storage falso', () => {
  const s = memStorage();
  assert.deepEqual(loadFavorites(s), []);
  saveFavorites(s, [post(), post({ id: 'n2', title: 'Outra' })]);
  const loaded = loadFavorites(s);
  assert.equal(loaded.length, 2);
  assert.equal(loaded[0].id, 'n1');
  assert.equal(loaded[1].title, 'Outra');
  assert.equal(JSON.parse(s.getItem(FAVORITES_KEY)).length, 2);
});

test('loadFavorites: JSON corrompido ou formato inválido → []', () => {
  const s = memStorage();
  s.setItem(FAVORITES_KEY, '{corrompido');
  assert.deepEqual(loadFavorites(s), []);
  s.setItem(FAVORITES_KEY, '"só uma string"');
  assert.deepEqual(loadFavorites(s), []);
  s.setItem(FAVORITES_KEY, '{"id":"n1"}');
  assert.deepEqual(loadFavorites(s), []);
  s.setItem(FAVORITES_KEY, '[{"id":"n1"},{"title":"sem id"},null,42]');
  assert.deepEqual(loadFavorites(s).map((p) => p.id), ['n1']); // entradas inválidas ignoradas
});

test('loadFavorites: sem storage devolve []; saveFavorites sem storage devolve false', () => {
  assert.deepEqual(loadFavorites(null), []);
  assert.equal(saveFavorites(null, [post()]), false);
});

// ── Toggle / consulta ───────────────────────────────────────────────────────
test('toggleFavorite: adiciona no fim se não existe, remove se existe, nunca duplica', () => {
  const a = post();
  const b = post({ id: 'n2' });
  let list = toggleFavorite([], a);
  assert.equal(list.length, 1);
  list = toggleFavorite(list, b);
  assert.deepEqual(list.map((p) => p.id), ['n1', 'n2']);
  list = toggleFavorite(list, a);
  assert.deepEqual(list.map((p) => p.id), ['n2']); // removeu o primeiro
  list = toggleFavorite(list, b);
  assert.deepEqual(list, []);
  // nunca duplica: alternar o mesmo duas vezes volta ao estado inicial
  list = toggleFavorite(toggleFavorite([], a), a);
  assert.deepEqual(list, []);
});

test('toggleFavorite: ignora post sem id e não altera a lista original', () => {
  const list = [postSnapshot(post())];
  assert.deepEqual(toggleFavorite(list, { title: 'Sem id' }), list);
  assert.deepEqual(toggleFavorite(list, null), list);
  assert.equal(list.length, 1); // original intacta
  assert.deepEqual(toggleFavorite(null, post()), [postSnapshot(post())]);
});

test('isFavorite / favoritesCount', () => {
  const list = [postSnapshot(post()), postSnapshot(post({ id: 'n2' }))];
  assert.equal(isFavorite(list, 'n1'), true);
  assert.equal(isFavorite(list, 'n2'), true);
  assert.equal(isFavorite(list, 'n9'), false);
  assert.equal(isFavorite(list, ''), false);
  assert.equal(isFavorite(null, 'n1'), false);
  assert.equal(favoritesCount(list), 2);
  assert.equal(favoritesCount([]), 0);
  assert.equal(favoritesCount(null), 0);
});

// ── Botão de marcador ──────────────────────────────────────────────────────
test('favoriteButtonHtml: estado salvo/não salvo, aria-pressed e aria-label', () => {
  const off = favoriteButtonHtml(post(), false);
  assert.match(off, /class="fav-btn"/);
  assert.match(off, /aria-pressed="false"/);
  assert.match(off, /aria-label="Salvar notícia"/);
  assert.match(off, /data-post-id="n1"/);
  assert.match(off, /<svg/);
  const on = favoriteButtonHtml(post(), true);
  assert.match(on, /class="fav-btn is-fav"/);
  assert.match(on, /aria-pressed="true"/);
  assert.match(on, /aria-label="Remover dos salvos"/);
});

test('paintFavoriteButtons: atualiza todos os [data-fav] conforme o estado atual', () => {
  const s = memStorage();
  saveFavorites(s, [post()]);
  const mkBtn = (id) => {
    const attrs = { 'data-post-id': id };
    const classes = new Set();
    return {
      getAttribute: (k) => attrs[k] ?? null,
      setAttribute: (k, v) => { attrs[k] = v; },
      classList: { toggle: (c, on) => { on ? classes.add(c) : classes.delete(c); }, has: (c) => classes.has(c) },
      attrs, classes,
    };
  };
  const b1 = mkBtn('n1'), b2 = mkBtn('n2');
  const root = { querySelectorAll: (sel) => (sel === '[data-fav]' ? [b1, b2] : []) };
  paintFavoriteButtons(root, s);
  assert.equal(b1.classes.has('is-fav'), true);
  assert.equal(b1.attrs['aria-pressed'], 'true');
  assert.equal(b1.attrs['aria-label'], 'Remover dos salvos');
  assert.equal(b2.classes.has('is-fav'), false);
  assert.equal(b2.attrs['aria-pressed'], 'false');
  assert.equal(b2.attrs['aria-label'], 'Salvar notícia');
});

test('toggleFavoriteForPost: alterna, grava e devolve o estado final', () => {
  const s = memStorage();
  assert.equal(toggleFavoriteForPost(post(), s), true);
  assert.equal(loadFavorites(s).length, 1);
  assert.equal(toggleFavoriteForPost(post(), s), false);
  assert.deepEqual(loadFavorites(s), []);
  assert.equal(toggleFavoriteForPost({ title: 'Sem id' }, s), false);
});

// ── Página de salvos ────────────────────────────────────────────────────────
const fakeHost = () => {
  const handlers = {};
  const host = {
    innerHTML: '',
    listeners: handlers,
    addEventListener: (type, fn) => { handlers[type] = fn; },
    removeEventListener: (type) => { delete handlers[type]; },
    contains: () => true,
  };
  return host;
};

test('mountFavoritesPage: estado vazio igual ao do app; com salvos, lista com row() e botão remover', () => {
  const s = memStorage();
  const host = fakeHost();
  const cleanup = mountFavoritesPage(host, { storage: s });
  assert.equal(typeof cleanup, 'function');
  assert.match(host.innerHTML, /NOTÍCIAS SALVAS/);
  assert.match(host.innerHTML, /Você ainda não salvou nenhuma notícia\./);
  assert.match(host.innerHTML, /Toque no ícone de marcador nas notícias para guardá-las aqui\./);

  saveFavorites(s, [post(), post({ id: 'n2', title: 'Segunda' })]);
  const cleanup2 = mountFavoritesPage(host, { storage: s });
  assert.match(host.innerHTML, /2 notícias salvas/);
  assert.match(host.innerHTML, /class="row"/); // lista usa row() de render.js
  assert.match(host.innerHTML, /Chuva forte em Horizonte/);
  assert.match(host.innerHTML, /Segunda/);
  assert.match(host.innerHTML, /data-fav-remove="n1"/);
  assert.match(host.innerHTML, /\/materia\/n1\//); // clicar navega para a matéria
  assert.equal(host.innerHTML.includes('Você ainda não salvou'), false);
  cleanup();
  cleanup2();
});

test('mountFavoritesPage: botão remover tira o salvo e redesenha; cleanup remove o listener', () => {
  const s = memStorage();
  saveFavorites(s, [post(), post({ id: 'n2', title: 'Segunda' })]);
  const host = fakeHost();
  const cleanup = mountFavoritesPage(host, { storage: s });
  assert.equal(typeof host.listeners.click, 'function');
  const btn = { getAttribute: () => 'n1' };
  host.listeners.click({ target: { closest: () => btn }, preventDefault: () => {} });
  assert.deepEqual(loadFavorites(s).map((p) => p.id), ['n2']);
  assert.match(host.innerHTML, /1 notícia salva/);
  assert.equal(host.innerHTML.includes('Chuva forte em Horizonte'), false);
  cleanup();
  assert.equal(host.listeners.click, undefined);
});

test('mountFavoritesPage: sem host devolve cleanup vazio sem estourar', () => {
  assert.equal(typeof mountFavoritesPage(null), 'function');
  mountFavoritesPage(null)();
});

test('ensureFavoritesCss: sem document não estoura', () => {
  ensureFavoritesCss(null);
});

// ── CSS ─────────────────────────────────────────────────────────────────────
test('FAVORITES_CSS: contém os seletores principais e usa variáveis do portal', () => {
  for (const sel of ['.favorites', '.favorites__head', '.favorites__list', '.fav-item',
    '.fav-item__remove', '.favorites__empty', '.fav-btn', '.fav-btn.is-fav']) {
    assert.ok(FAVORITES_CSS.includes(sel), `falta ${sel}`);
  }
  for (const v of ['var(--or)', 'var(--card)', 'var(--line)', 'var(--tx)', 'var(--tx2)', 'var(--mute)']) {
    assert.ok(FAVORITES_CSS.includes(v), `falta ${v}`);
  }
  assert.match(FAVORITES_CSS, /\.fav-btn\.is-fav svg\{[^}]*fill:var\(--or\)/);
});
