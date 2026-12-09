// Testes da contagem de visualizações do portal (POST /v1/views).
// Rodar:  TZ=America/Fortaleza node --test tests/portal/views.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getVisitorId, newVisitorId, recordView, recordViewOnce } from '../../public/portal/js/views.js';

const VISITOR_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;

function fakeStorage(seed = {}) {
  const m = new Map(Object.entries(seed));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    _map: m,
  };
}
const throwingStorage = {
  getItem: () => { throw new Error('sem acesso'); },
  setItem: () => { throw new Error('sem acesso'); },
};

test('newVisitorId: formato válido e diferente a cada chamada', () => {
  const a = newVisitorId();
  const b = newVisitorId();
  assert.match(a, VISITOR_ID_RE);
  assert.match(b, VISITOR_ID_RE);
  assert.notEqual(a, b);
});

test('getVisitorId: devolve o id guardado sem trocar; cria e guarda quando não há', () => {
  const stored = fakeStorage({ 'hn:visitor': 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee' });
  assert.equal(getVisitorId(stored), 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee');
  assert.equal(stored._map.get('hn:visitor'), 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee');
  const empty = fakeStorage();
  const id = getVisitorId(empty);
  assert.match(id, VISITOR_ID_RE);
  assert.equal(empty._map.get('hn:visitor'), id);
  assert.equal(getVisitorId(empty), id); // segunda chamada reusa o guardado
});

test('getVisitorId: id guardado inválido é trocado; storage inacessível devolve null', () => {
  const bad = fakeStorage({ 'hn:visitor': 'tem/barra' });
  const id = getVisitorId(bad);
  assert.match(id, VISITOR_ID_RE);
  assert.notEqual(id, 'tem/barra');
  assert.equal(getVisitorId(throwingStorage), null);
});

test('recordView: POST /v1/views com postId e visitorId, devolve o JSON do servidor', async () => {
  const realFetch = globalThis.fetch;
  const realStorage = globalThis.localStorage;
  globalThis.localStorage = fakeStorage({ 'hn:visitor': 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee' });
  let seen = null;
  globalThis.fetch = async (url, opts) => {
    seen = { url, opts };
    return { ok: true, json: async () => ({ ok: true, counted: true, totalViews: 42 }) };
  };
  try {
    assert.deepEqual(await recordView('p1'), { ok: true, counted: true, totalViews: 42 });
    assert.equal(seen.url, '/v1/views');
    assert.equal(seen.opts.method, 'POST');
    assert.equal(seen.opts.headers['Content-Type'], 'application/json');
    assert.deepEqual(JSON.parse(seen.opts.body), { postId: 'p1', visitorId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee' });
    assert.equal(seen.opts.keepalive, true);
  } finally {
    globalThis.fetch = realFetch;
    globalThis.localStorage = realStorage;
  }
});

test('recordView: HTTP != 2xx, rede fora do ar, sem postId ou sem visitorId devolve null', async () => {
  const realFetch = globalThis.fetch;
  const realStorage = globalThis.localStorage;
  globalThis.localStorage = fakeStorage({ 'hn:visitor': 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee' });
  try {
    globalThis.fetch = async () => ({ ok: false, status: 429, json: async () => ({}) });
    assert.equal(await recordView('p1'), null);
    globalThis.fetch = async () => { throw new Error('offline'); };
    assert.equal(await recordView('p1'), null);
    assert.equal(await recordView(''), null);
    assert.equal(await recordView(null), null);
    globalThis.localStorage = throwingStorage;
    assert.equal(await recordView('p1'), null);
  } finally {
    globalThis.fetch = realFetch;
    globalThis.localStorage = realStorage;
  }
});

test('recordViewOnce: uma vez por matéria por aba; outra matéria conta; sessão indisponível conta mesmo assim', async () => {
  const realFetch = globalThis.fetch;
  const realStorage = globalThis.localStorage;
  globalThis.localStorage = fakeStorage({ 'hn:visitor': 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee' });
  let calls = 0;
  globalThis.fetch = async () => { calls++; return { ok: true, json: async () => ({ ok: true, counted: true }) }; };
  try {
    const session = fakeStorage();
    assert.deepEqual(await recordViewOnce('p1', session), { ok: true, counted: true });
    assert.equal(calls, 1);
    assert.equal(await recordViewOnce('p1', session), null); // mesma aba, mesma matéria: não reenvia
    assert.equal(calls, 1);
    await recordViewOnce('p2', session);
    assert.equal(calls, 2);
    await recordViewOnce('p3', throwingStorage); // sessão inacessível: conta mesmo assim
    assert.equal(calls, 3);
    assert.equal(await recordViewOnce('', session), null);
  } finally {
    globalThis.fetch = realFetch;
    globalThis.localStorage = realStorage;
  }
});
