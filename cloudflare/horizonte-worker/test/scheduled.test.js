// Testes do cron de agendamento de publicação (Etapa 7).
// Rascunho com scheduledAt vencido vira publicado e dispara 1 push; o resto
// fica intacto; uma segunda passada não republica nem duplica o push.
// Rodar:  node --test test/scheduled.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createScheduledHandler, scheduledMs } from '../src/scheduled.js';
import { createNotifyHandlers } from '../src/notify.js';
import { createApp } from '../src/index.js';
import worker from '../src/index.js';
import { fakeFirestore, fakeOneSignal } from './helpers.js';

const NOW = Date.parse('2026-12-09T12:00:00Z');
const past = new Date(NOW - 60_000);
const future = new Date(NOW + 60_000);

function setup(seed = {}, osOpts) {
  const fs = fakeFirestore(seed);
  const onesignal = fakeOneSignal(osOpts);
  const notify = createNotifyHandlers({ fs, onesignal, now: () => NOW });
  const run = createScheduledHandler({ fs, sendNewsPush: notify.sendNewsPush, now: () => NOW });
  return { fs, onesignal, run };
}

const draftDue = (over = {}) => ({
  titulo: 'Obra na avenida', categoria: 'Cidade', status: 'rascunho', scheduledAt: past, ...over,
});

test('scheduledMs: aceita Date, número e ISO; inválido = null', () => {
  assert.equal(scheduledMs(past), NOW - 60_000);
  assert.equal(scheduledMs(NOW - 1000), NOW - 1000);
  assert.equal(scheduledMs('2026-12-09T11:59:00.000Z'), NOW - 60_000);
  assert.equal(scheduledMs(undefined), null);
  assert.equal(scheduledMs(null), null);
  assert.equal(scheduledMs('não é data'), null);
  assert.equal(scheduledMs(new Date('inválida')), null);
  assert.equal(scheduledMs(NaN), null);
});

test('venceu → publica, apaga scheduledAt, preenche publicadoEm e dispara 1 push', async () => {
  const { fs, onesignal, run } = setup({ 'noticias/p1': draftDue() });
  const r = await run();
  assert.deepEqual(r, { ok: true, checked: 1, due: 1, published: ['p1'], pushed: ['p1'], failed: [] });

  const doc = await fs.get('noticias/p1');
  assert.equal(doc.status, 'publicado');
  assert.equal(doc.publicadoEm instanceof Date, true);
  assert.equal(doc.publicadoEm.getTime(), NOW);
  assert.equal('scheduledAt' in doc, false);
  assert.equal(doc.titulo, 'Obra na avenida');

  assert.equal(onesignal.sent.length, 1);
  const p = onesignal.sent[0];
  assert.deepEqual(p.included_segments, ['All']);
  assert.equal(p.headings.en, 'CIDADE');
  assert.equal(p.contents.en, 'Obra na avenida');
  assert.deepEqual(p.data, { postId: 'p1' });
  assert.equal(typeof p.idempotency_key, 'string');
});

test('venceu exatamente agora (scheduledAt == agora) → publica', async () => {
  const { fs, run } = setup({ 'noticias/p1': draftDue({ scheduledAt: new Date(NOW) }) });
  const r = await run();
  assert.deepEqual(r.published, ['p1']);
  assert.equal((await fs.get('noticias/p1')).status, 'publicado');
});

test('não venceu → intocado, sem push', async () => {
  const { fs, onesignal, run } = setup({ 'noticias/p1': draftDue({ scheduledAt: future }) });
  const r = await run();
  assert.deepEqual(r, { ok: true, checked: 1, due: 0, published: [], pushed: [], failed: [] });
  const doc = await fs.get('noticias/p1');
  assert.equal(doc.status, 'rascunho');
  assert.equal(doc.scheduledAt.getTime(), future.getTime());
  assert.equal(onesignal.sent.length, 0);
});

test('já publicado → intocado, sem push (mesmo com scheduledAt vencido e velho)', async () => {
  const { fs, onesignal, run } = setup({
    'noticias/p1': { titulo: 'T', status: 'publicado', publicadoEm: new Date(NOW - 3_600_000), scheduledAt: past },
  });
  const r = await run();
  assert.deepEqual(r, { ok: true, checked: 0, due: 0, published: [], pushed: [], failed: [] });
  const doc = await fs.get('noticias/p1');
  assert.equal(doc.status, 'publicado');
  assert.equal(doc.publicadoEm.getTime(), NOW - 3_600_000);
  assert.equal('scheduledAt' in doc, true); // não é o cron que limpa resto velho
  assert.equal(onesignal.sent.length, 0);
});

test('rascunho sem scheduledAt → intocado, sem push', async () => {
  const { fs, onesignal, run } = setup({
    'noticias/p1': { titulo: 'T', status: 'rascunho' },
    'noticias/p2': { titulo: 'U', status: 'rascunho', scheduledAt: 'lixo' },
  });
  const r = await run();
  assert.deepEqual(r, { ok: true, checked: 2, due: 0, published: [], pushed: [], failed: [] });
  assert.equal((await fs.get('noticias/p1')).status, 'rascunho');
  assert.equal((await fs.get('noticias/p2')).status, 'rascunho');
  assert.equal(onesignal.sent.length, 0);
});

test('segunda passada → sem republicar e sem push duplicado', async () => {
  const { fs, onesignal, run } = setup({ 'noticias/p1': draftDue() });
  await run();
  const r2 = await run();
  assert.deepEqual(r2, { ok: true, checked: 0, due: 0, published: [], pushed: [], failed: [] });
  assert.equal(onesignal.sent.length, 1);
  assert.equal((await fs.get('noticias/p1')).publicadoEm.getTime(), NOW);
});

test('transação re-confere: virou publicado entre a consulta e a transação → sem push', async () => {
  // A consulta devolve o rascunho (foto velha), mas na hora da transação o
  // doc já está publicado — a trava dentro da transação tem que barrar.
  const fs = fakeFirestore({
    'noticias/p1': { titulo: 'T', status: 'publicado', publicadoEm: new Date(NOW - 1000) },
  });
  const stale = [{ id: 'p1', titulo: 'T', status: 'rascunho', scheduledAt: past }];
  fs.query = async () => stale;
  const onesignal = fakeOneSignal();
  const notify = createNotifyHandlers({ fs, onesignal, now: () => NOW });
  const run = createScheduledHandler({ fs, sendNewsPush: notify.sendNewsPush, now: () => NOW });

  const r = await run();
  assert.deepEqual(r, { ok: true, checked: 1, due: 1, published: [], pushed: [], failed: [] });
  assert.equal(onesignal.sent.length, 0);
  assert.equal((await fs.get('noticias/p1')).publicadoEm.getTime(), NOW - 1000);
});

test('push falhou num doc → os outros seguem; publicação fica e não duplica na próxima passada', async () => {
  const fs = fakeFirestore({
    'noticias/p1': draftDue({ titulo: 'Primeira' }),
    'noticias/p2': draftDue({ titulo: 'Segunda' }),
  });
  const sent = [];
  const flaky = {
    sent,
    async send(payload) {
      if (payload.data.postId === 'p1') throw new Error('OneSignal fora do ar');
      sent.push(payload);
      return { ok: true, id: 'notif-1', recipients: 1, message: null };
    },
  };
  const notify = createNotifyHandlers({ fs, onesignal: flaky, now: () => NOW });
  const run = createScheduledHandler({ fs, sendNewsPush: notify.sendNewsPush, now: () => NOW });

  const r = await run();
  assert.deepEqual(r.published, ['p1', 'p2']);
  assert.deepEqual(r.pushed, ['p2']);
  assert.deepEqual(r.failed, ['p1']);
  assert.equal(sent.length, 1);
  // Os dois estão publicados; na próxima passada nada é republicado nem reenviado.
  const r2 = await run();
  assert.deepEqual(r2.published, []);
  assert.equal(sent.length, 1);
  assert.equal((await fs.get('noticias/p1')).status, 'publicado');
});

test('wrangler.toml declara o cron de 5 em 5 minutos', () => {
  const toml = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');
  assert.match(toml, /\[triggers\]\s*\ncrons\s*=\s*\["\*\/5 \* \* \* \*"\]/);
});

test('index.js exporta scheduled e createApp carrega o handler', () => {
  assert.equal(typeof worker.scheduled, 'function');
  assert.equal(typeof worker.fetch, 'function');
  const run = async () => ({ ok: true });
  const app = createApp({
    env: {}, verifyIdToken: async () => ({}), notify: {}, billing: {}, scheduled: run,
  });
  assert.equal(app.scheduled, run);
  const semCron = createApp({ env: {}, verifyIdToken: async () => ({}), notify: {}, billing: {} });
  assert.equal(semCron.scheduled, null);
});
