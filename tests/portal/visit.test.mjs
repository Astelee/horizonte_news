// Testes da contagem de visitantes do site (POST /v1/visit).
// Rodar:  TZ=America/Fortaleza node --test tests/portal/visit.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recordVisit, recordVisitOnce } from '../../public/portal/js/views.js';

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

test('recordVisit: POST /v1/visit só com visitorId, devolve o JSON do servidor', async () => {
  const realFetch = globalThis.fetch;
  const realStorage = globalThis.localStorage;
  globalThis.localStorage = fakeStorage({ 'hn:visitor': 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee' });
  let seen = null;
  globalThis.fetch = async (url, opts) => {
    seen = { url, opts };
    return { ok: true, json: async () => ({ ok: true, counted: true, uniqueVisitors: 7, totalVisits: 12 }) };
  };
  try {
    assert.deepEqual(await recordVisit(), { ok: true, counted: true, uniqueVisitors: 7, totalVisits: 12 });
    assert.equal(seen.url, '/v1/visit');
    assert.equal(seen.opts.method, 'POST');
    assert.equal(seen.opts.headers['Content-Type'], 'application/json');
    assert.deepEqual(JSON.parse(seen.opts.body), { visitorId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee' });
    assert.equal(seen.opts.keepalive, true);
  } finally {
    globalThis.fetch = realFetch;
    globalThis.localStorage = realStorage;
  }
});

test('recordVisit: HTTP != 2xx, rede fora do ar ou sem visitorId devolve null (nunca quebra a página)', async () => {
  const realFetch = globalThis.fetch;
  const realStorage = globalThis.localStorage;
  globalThis.localStorage = fakeStorage({ 'hn:visitor': 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee' });
  try {
    globalThis.fetch = async () => ({ ok: false, status: 429, json: async () => ({}) });
    assert.equal(await recordVisit(), null);
    globalThis.fetch = async () => { throw new Error('offline'); };
    assert.equal(await recordVisit(), null);
    globalThis.localStorage = throwingStorage;
    assert.equal(await recordVisit(), null);
  } finally {
    globalThis.fetch = realFetch;
    globalThis.localStorage = realStorage;
  }
});

test('recordVisitOnce: uma vez por sessão; segunda entrada na mesma aba não reenvia', async () => {
  const realFetch = globalThis.fetch;
  const realStorage = globalThis.localStorage;
  globalThis.localStorage = fakeStorage({ 'hn:visitor': 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee' });
  let calls = 0;
  globalThis.fetch = async () => { calls++; return { ok: true, json: async () => ({ ok: true, counted: true }) }; };
  try {
    const session = fakeStorage();
    assert.deepEqual(await recordVisitOnce(session), { ok: true, counted: true });
    assert.equal(calls, 1);
    assert.equal(await recordVisitOnce(session), null); // mesma aba: não reenvia
    assert.equal(calls, 1);
    await recordVisitOnce(throwingStorage); // sessão inacessível: conta mesmo assim
    assert.equal(calls, 2);
  } finally {
    globalThis.fetch = realFetch;
    globalThis.localStorage = realStorage;
  }
});

test('recordVisitOnce: usa o MESMO id anônimo das views (hn:visitor)', async () => {
  const realFetch = globalThis.fetch;
  const realStorage = globalThis.localStorage;
  const local = fakeStorage();
  globalThis.localStorage = local;
  let body = null;
  globalThis.fetch = async (_url, opts) => {
    body = JSON.parse(opts.body);
    return { ok: true, json: async () => ({ ok: true, counted: true }) };
  };
  try {
    await recordVisitOnce(fakeStorage());
    assert.equal(body.visitorId, local._map.get('hn:visitor'));
    assert.match(body.visitorId, /^[A-Za-z0-9_-]{8,64}$/);
  } finally {
    globalThis.fetch = realFetch;
    globalThis.localStorage = realStorage;
  }
});
