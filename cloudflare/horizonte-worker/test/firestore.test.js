import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeFields, encodeFields, createFirestore } from '../src/firestore.js';
import { deterministicUuid, sha256Hex, timingSafeEqual, truncate, requireDocId, fetchWithTimeout } from '../src/util.js';

test('codifica e decodifica tipos do Firestore (ida e volta)', () => {
  const original = {
    s: 'texto', i: 42, d: 1.5, b: true, n: null,
    t: new Date('2026-03-01T12:00:00.000Z'),
    a: ['x', 2, { k: 'v' }], vazio: [], m: { dentro: { fundo: 1 } },
  };
  const back = decodeFields(encodeFields(original));
  assert.deepEqual(back, original);
  assert.equal(encodeFields({ i: 7 }).i.integerValue, '7');
});

test('patch envia updateMask só com os campos informados + campos apagados', async () => {
  let seen;
  const fs = createFirestore({
    projectId: 'p',
    getToken: async () => 'tok',
    fetchImpl: async (url, init) => {
      seen = { url, init };
      return { ok: true, status: 200, json: async () => ({}) };
    },
  });
  await fs.patch('users_xp/u1', { premiumTier: 'pro' }, { deleteFields: ['premiumTrial'], mustExist: true });
  assert.match(seen.url, /updateMask\.fieldPaths=premiumTier/);
  assert.match(seen.url, /updateMask\.fieldPaths=premiumTrial/);
  assert.match(seen.url, /currentDocument\.exists=true/);
  assert.equal(seen.init.method, 'PATCH');
  assert.equal(JSON.parse(seen.init.body).fields.premiumTier.stringValue, 'pro');
  assert.equal(seen.init.headers.authorization, 'Bearer tok');
});

test('queryRecent: cursor `before` vira filtro LESS_THAN no campo da ordenação', async () => {
  let seen;
  const fs = createFirestore({
    projectId: 'p',
    getToken: async () => 'tok',
    fetchImpl: async (url, init) => {
      seen = { url, init };
      return { ok: true, status: 200, json: async () => [] };
    },
  });
  await fs.queryRecent('noticias', {
    where: [['status', 'publicado']],
    orderBy: 'publicadoEm',
    limit: 12,
    before: new Date('2026-12-05T19:30:00.000Z'),
  });
  const q = JSON.parse(seen.init.body).structuredQuery;
  assert.equal(q.from[0].collectionId, 'noticias');
  assert.equal(q.limit, 12);
  // Igualdade (status) + cursor (publicadoEm) viram um AND com 2 filtros.
  const filters = q.where.compositeFilter.filters;
  assert.equal(filters.length, 2);
  assert.equal(filters[0].fieldFilter.op, 'EQUAL');
  const cursor = filters[1].fieldFilter;
  assert.equal(cursor.field.fieldPath, 'publicadoEm');
  assert.equal(cursor.op, 'LESS_THAN');
  assert.equal(cursor.value.timestampValue, '2026-12-05T19:30:00.000Z');
  assert.deepEqual(q.orderBy, [{ field: { fieldPath: 'publicadoEm' }, direction: 'DESCENDING' }]);
});

test('queryRecent: sem `before`, nenhum filtro de cursor (caminho do sitemap)', async () => {
  let seen;
  const fs = createFirestore({
    projectId: 'p',
    getToken: async () => 'tok',
    fetchImpl: async (url, init) => {
      seen = { url, init };
      return { ok: true, status: 200, json: async () => [] };
    },
  });
  await fs.queryRecent('noticias', { where: [['status', 'publicado']], orderBy: 'publicadoEm', limit: 5 });
  const q = JSON.parse(seen.init.body).structuredQuery;
  assert.equal(q.where.fieldFilter.op, 'EQUAL'); // filtro único, sem composite
  assert.equal(JSON.stringify(q).includes('LESS_THAN'), false);
});

test('get devolve null em 404 e create converte 409', async () => {
  const fs404 = createFirestore({ projectId: 'p', getToken: async () => 't', fetchImpl: async () => ({ ok: false, status: 404 }) });
  assert.equal(await fs404.get('a/b'), null);
  const fs409 = createFirestore({ projectId: 'p', getToken: async () => 't', fetchImpl: async () => ({ ok: false, status: 409, text: async () => '' }) });
  await assert.rejects(() => fs409.create('a', 'b', {}), (e) => e.status === 409);
});

test('utilitários: uuid determinístico, hash, comparação segura, truncar e ids', async () => {
  assert.equal(await deterministicUuid('x'), await deterministicUuid('x'));
  assert.notEqual(await deterministicUuid('x'), await deterministicUuid('y'));
  assert.match(await deterministicUuid('x'), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal((await sha256Hex('abc')).length, 64);
  assert.ok(timingSafeEqual('segredo', 'segredo'));
  assert.ok(!timingSafeEqual('segredo', 'segredO'));
  assert.ok(!timingSafeEqual('a', 'ab'));
  assert.equal(truncate('a   b\n c', 100), 'a b c');
  assert.equal(truncate('x'.repeat(10), 4), 'xxxx…');
  assert.throws(() => requireDocId('a/b', 'x'));
  assert.throws(() => requireDocId('..', 'x'));
  assert.equal(requireDocId('abc_123', 'x'), 'abc_123');
});
// ── Timeout dos fetches (defesa em profundidade: nenhum fetch do Worker pode
// travar o handler para sempre) ─────────────────────────────────────────────
test('fetchWithTimeout: resolve rápido passa; fetch travado rejeita 504', async () => {
  assert.equal(await fetchWithTimeout(async () => 'ok', 'https://x', undefined, 100), 'ok');
  const start = Date.now();
  await assert.rejects(
    () => fetchWithTimeout(() => new Promise(() => {}), 'https://x', undefined, 50),
    (e) => e.status === 504 && e.code === 'upstream_timeout');
  assert.ok(Date.now() - start < 5000, 'não esperou o fetch travado');
});

test('firestore: get() com Firestore travado rejeita 504 dentro do limite', async () => {
  const fs = createFirestore({
    projectId: 'p',
    getToken: async () => 'tok',
    fetchImpl: () => new Promise(() => {}), // nunca resolve
    fetchTimeoutMs: 50,
  });
  const start = Date.now();
  await assert.rejects(() => fs.get('a/b'), (e) => e.status === 504 && e.code === 'upstream_timeout');
  assert.ok(Date.now() - start < 5000, 'não esperou o fetch travado');
});

test('firestore: transação em ABORTED continua repetindo (regressão do timeout)', async () => {
  let calls = 0;
  const fs = createFirestore({
    projectId: 'p',
    getToken: async () => 'tok',
    fetchImpl: async (url) => {
      calls += 1;
      if (url.endsWith(':beginTransaction')) return { ok: true, json: async () => ({ transaction: 'tx' }) };
      if (url.endsWith(':batchGet')) return { ok: true, json: async () => [] };
      // commit aborta 2x e depois confirma
      if (calls <= 8) return { ok: false, status: 409, json: async () => ({ error: { status: 'ABORTED', message: 'x' } }) };
      return { ok: true, json: async () => ({}) };
    },
  });
  const r = await fs.runTransaction(['a/b'], () => [{ type: 'update', path: 'a/b', data: { n: 1 } }]);
  assert.equal(r.committed, true);
  assert.ok(calls >= 9, 'repetiu após ABORTED');
});

test('firestore: transação sem escritas ou com erro libera a trava (rollback)', async () => {
  for (const readOk of [true, false]) {
    const urls = [];
    const fs = createFirestore({
      projectId: 'p',
      getToken: async () => 'tok',
      fetchImpl: async (url) => {
        urls.push(url.split(':').pop());
        if (url.endsWith(':beginTransaction')) return { ok: true, status: 200, json: async () => ({ transaction: 'tx' }) };
        if (url.endsWith(':batchGet') && !readOk) return { ok: false, status: 500, json: async () => ({}), text: async () => '' };
        return { ok: true, status: 200, json: async () => [] };
      },
    });
    const run = fs.runTransaction(['a/b'], () => null);
    if (readOk) assert.deepEqual(await run, { committed: false });
    else await assert.rejects(run);
    assert.deepEqual(urls, ['beginTransaction', 'batchGet', 'rollback']);
  }
});