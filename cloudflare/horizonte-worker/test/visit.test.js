// Testes da contagem de visitantes do site (POST /v1/visit).
// Rodar:  node --test test/visit.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VISIT_COOLDOWN_MS, createVisitHandlers } from '../src/visit.js';
import { HttpError } from '../src/util.js';
import { fakeFirestore } from './helpers.js';

const T0 = Date.parse('2026-12-12T12:00:00Z');
const UA_HUMANO = 'Mozilla/5.0 (Linux; Android 13; POCO X6 Pro 5G) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36';
const VISITOR = '11111111-2222-4333-8444-555555555555';
const OUTRO = '99999999-8888-4777-8666-555555555555';
const code = (c) => (e) => e.code === c;

function setup(nowMs = T0) {
  const fs = fakeFirestore();
  return { fs, h: createVisitHandlers({ fs, now: () => nowMs }) };
}

test('VISIT_COOLDOWN_MS é 24 h', () => {
  assert.equal(VISIT_COOLDOWN_MS, 24 * 3600 * 1000);
});

test('primeira visita: cria site_stats/visitors e site_visitors, com createdAt (sem e-mail)', async () => {
  const { fs, h } = setup();
  const r = await h.record({ visitorId: VISITOR }, UA_HUMANO);
  assert.deepEqual(r, { ok: true, counted: true, reason: null, uniqueVisitors: 1, totalVisits: 1 });
  const stats = fs.docs.get('site_stats/visitors');
  assert.equal(stats.uniqueVisitors, 1);
  assert.equal(stats.totalVisits, 1);
  assert.ok(stats.lastVisitAt instanceof Date);
  assert.equal(stats.lastVisitAt.getTime(), T0);
  assert.ok(stats.createdAt instanceof Date);
  assert.equal(stats.createdAt.getTime(), T0);
  const visitor = fs.docs.get(`site_visitors/${VISITOR}`);
  assert.ok(visitor.firstSeenAt instanceof Date);
  assert.equal(visitor.firstSeenAt.getTime(), T0);
  assert.ok(visitor.lastSeenAt instanceof Date);
  assert.equal(visitor.lastSeenAt.getTime(), T0);
  assert.equal('userEmail' in visitor, false); // anônimo: nunca grava e-mail
  assert.equal('userName' in visitor, false);
  assert.equal('ip' in visitor, false);
  assert.equal('userAgent' in visitor, false);
  assert.equal('userEmail' in stats, false);
});

test('mesmo visitante dentro de 24 h: não conta de novo nem mexe no lastVisitAt', async () => {
  const { fs, h } = setup();
  await h.record({ visitorId: VISITOR }, UA_HUMANO);
  const before = fs.docs.get(`site_visitors/${VISITOR}`).lastSeenAt;
  const r = await h.record({ visitorId: VISITOR }, UA_HUMANO);
  assert.deepEqual(r, { ok: true, counted: false, reason: 'cooldown', uniqueVisitors: 1, totalVisits: 1 });
  assert.equal(fs.docs.get('site_stats/visitors').totalVisits, 1);
  assert.equal(fs.docs.get('site_stats/visitors').uniqueVisitors, 1);
  assert.equal(fs.docs.get(`site_visitors/${VISITOR}`).lastSeenAt, before);
});

test('depois de 24 h o mesmo visitante conta de novo, sem subir uniqueVisitors e sem trocar createdAt', async () => {
  const { fs } = setup();
  const h1 = createVisitHandlers({ fs, now: () => T0 });
  await h1.record({ visitorId: VISITOR }, UA_HUMANO);
  const h2 = createVisitHandlers({ fs, now: () => T0 + 25 * 3600 * 1000 });
  const r = await h2.record({ visitorId: VISITOR }, UA_HUMANO);
  assert.deepEqual(r, { ok: true, counted: true, reason: null, uniqueVisitors: 1, totalVisits: 2 });
  assert.equal(fs.docs.get('site_stats/visitors').totalVisits, 2);
  assert.equal(fs.docs.get('site_stats/visitors').uniqueVisitors, 1);
  assert.equal(fs.docs.get('site_stats/visitors').createdAt.getTime(), T0);
  assert.equal(fs.docs.get(`site_visitors/${VISITOR}`).lastSeenAt.getTime(), T0 + 25 * 3600 * 1000);
  assert.equal(fs.docs.get(`site_visitors/${VISITOR}`).firstSeenAt.getTime(), T0);
});

test('outro visitante: totalVisits e uniqueVisitors sobem juntos', async () => {
  const { fs, h } = setup();
  await h.record({ visitorId: VISITOR }, UA_HUMANO);
  const r = await h.record({ visitorId: OUTRO }, UA_HUMANO);
  assert.deepEqual(r, { ok: true, counted: true, reason: null, uniqueVisitors: 2, totalVisits: 2 });
  assert.equal(fs.docs.get('site_stats/visitors').uniqueVisitors, 2);
});

test('robô não conta e não toca no Firestore', async () => {
  const { fs, h } = setup();
  for (const ua of ['Mozilla/5.0 (compatible; Googlebot/2.1)', 'facebookexternalhit/1.1', '']) {
    const r = await h.record({ visitorId: VISITOR }, ua);
    assert.deepEqual(r, { ok: true, counted: false, reason: 'bot', uniqueVisitors: null, totalVisits: null });
  }
  assert.equal(fs.docs.has('site_stats/visitors'), false);
  assert.equal(fs.docs.has(`site_visitors/${VISITOR}`), false);
});

test('recusa: id inválido ou ausente', async () => {
  const { h } = setup();
  await assert.rejects(() => h.record({ visitorId: 'curto' }, UA_HUMANO), code('invalid_request'));
  await assert.rejects(() => h.record({ visitorId: 'tem/barra-aqui-12345678' }, UA_HUMANO), code('invalid_request'));
  await assert.rejects(() => h.record({}, UA_HUMANO), code('invalid_request'));
  await assert.rejects(() => h.record({ visitorId: 123 }, UA_HUMANO), code('invalid_request'));
});

test('corrida: outro pedido criou o visitante primeiro (409) — não conta duas vezes', async () => {
  const { fs, h } = setup();
  // Simula a corrida no ponto exato em que o Firestore real devolveria
  // ALREADY_EXISTS: a transação aborta com 409 e o handler relê o total.
  const orig = fs.runTransaction.bind(fs);
  let once = true;
  fs.runTransaction = async (...args) => {
    if (once) {
      once = false;
      throw new HttpError(409, 'already_exists', 'já existe');
    }
    return orig(...args);
  };
  const r = await h.record({ visitorId: VISITOR }, UA_HUMANO);
  assert.deepEqual(r, { ok: true, counted: false, reason: 'already_counted', uniqueVisitors: 0, totalVisits: 0 });
  assert.equal(fs.docs.has('site_stats/visitors'), false);
  assert.equal(fs.docs.has(`site_visitors/${VISITOR}`), false);
});
