// Testes do autor no portal (Etapa 7): o autor (autorNome) chega no feed e
// aparece nos cards e na byline da matéria — e rascunho/agendada nunca vaza
// pelo fetchPost (só publicado é devolvido).
// Rodar:  TZ=America/Fortaleza node --test tests/portal/author.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { toPost, fetchPost } from '../../public/portal/js/api.js';
import { card, heroSlide, row } from '../../public/portal/js/render.js';

const base = { id: 'p1', titulo: 'Título da matéria', publicadoEm: '2026-12-09T12:00:00Z', status: 'publicado' };

// sessionStorage não existe no Node; o cache do api.js tolera a falta, mas o
// fake deixa o comportamento determinístico (e isola os casos por id).
const store = new Map();
globalThis.sessionStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => { store.set(k, String(v)); },
};

test('toPost: autorNome vira author; ausente = string vazia', () => {
  assert.equal(toPost({ ...base, autorNome: 'Diego Magno' }).author, 'Diego Magno');
  assert.equal(toPost({ ...base }).author, '');
  assert.equal(toPost({ ...base, autorNome: '' }).author, '');
});

test('card, heroSlide e row exibem o autor no meta; sem autor, só a data', () => {
  const com = card(toPost({ ...base, autorNome: 'Diego Magno' }));
  assert.match(com, /<span class="meta">Diego Magno · <time /);
  assert.match(heroSlide(toPost({ ...base, autorNome: 'Ana Souza' }), 0), /Ana Souza · <time /);
  assert.match(row(toPost({ ...base, autorNome: 'Ana Souza' })), /Ana Souza · <time /);

  const sem = card(toPost({ ...base }));
  assert.equal(sem.includes('Diego Magno'), false);
  assert.match(sem, /<span class="meta"><time /);
});

test('autor da matéria mostra "Redator: <autor>" no app.js e no pré-render do Worker', () => {
  const app = fs.readFileSync(new URL('../../public/portal/js/app.js', import.meta.url), 'utf8');
  assert.match(app, /Redator: <strong>\$\{esc\(p\.author\)\}<\/strong>/);
  const portal = fs.readFileSync(new URL('../../cloudflare/horizonte-worker/src/portal.js', import.meta.url), 'utf8');
  assert.match(portal, /Por \$\{escapeHtml\(post\.autorNome\)\}/);
  // O pré-render também leva o autor ao JSON-LD NewsArticle.
  assert.match(portal, /'@type': 'Person', name: post\.autorNome/);
});

test('feed do Worker entrega autorNome (FEED_FIELDS + feedItem)', () => {
  const portal = fs.readFileSync(new URL('../../cloudflare/horizonte-worker/src/portal.js', import.meta.url), 'utf8');
  assert.match(portal, /'autorNome'/);
  assert.match(portal, /autorNome: d\.autorNome \|\| ''/);
});

// Doc do Firestore no formato REST, como o fetchPost recebe.
function restDoc(id, fields) {
  const enc = (v) => {
    if (v instanceof Date) return { timestampValue: v.toISOString() };
    return { stringValue: v };
  };
  return {
    name: `projects/horizontenews-6b48f/databases/(default)/documents/noticias/${id}`,
    fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, enc(v)])),
  };
}

async function withFetch(doc, fn) {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ status: 200, ok: true, json: async () => doc });
  try {
    return await fn();
  } finally {
    globalThis.fetch = realFetch;
  }
}

test('fetchPost: publicada devolve o post com o autor', async () => {
  const post = await withFetch(
    restDoc('pub', { titulo: 'T', status: 'publicado', autorNome: 'Diego Magno', publicadoEm: '2026-12-09T12:00:00Z' }),
    () => fetchPost('pub'),
  );
  assert.equal(post?.title, 'T');
  assert.equal(post?.author, 'Diego Magno');
  assert.equal(post?.status, 'publicado');
});

test('fetchPost: rascunho agendado (status rascunho + scheduledAt) devolve null — nunca vaza', async () => {
  const post = await withFetch(
    restDoc('agendada', { titulo: 'Segredo', status: 'rascunho', autorNome: 'Diego Magno', publicadoEm: '2026-12-09T12:00:00Z', scheduledAt: new Date('2026-12-09T12:05:00Z') }),
    () => fetchPost('agendada'),
  );
  assert.equal(post, null);
});

test('fetchPost: rascunho sem agendamento também devolve null', async () => {
  const post = await withFetch(
    restDoc('rasc', { titulo: 'Rascunho', status: 'rascunho' }),
    () => fetchPost('rasc'),
  );
  assert.equal(post, null);
});