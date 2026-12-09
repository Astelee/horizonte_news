// Testes da contagem de visualizações do portal (POST /v1/views).
// Rodar:  node --test test/views.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VIEW_COOLDOWN_MS, createViewHandlers, isBot } from '../src/views.js';
import { fakeFirestore } from './helpers.js';

const T0 = Date.parse('2026-12-09T12:00:00Z');
const UA_HUMANO = 'Mozilla/5.0 (Linux; Android 13; POCO X6 Pro 5G) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36';
const VISITOR = '11111111-2222-4333-8444-555555555555';
const OUTRO = '99999999-8888-4777-8666-555555555555';
const code = (c) => (e) => e.code === c;

function setup(extra = {}, nowMs = T0) {
  const fs = fakeFirestore({
    'noticias/p1': { status: 'publicado', titulo: 'Título da matéria' },
    'noticias/p2': { status: 'rascunho', titulo: 'Rascunho' },
    ...extra,
  });
  return { fs, h: createViewHandlers({ fs, now: () => nowMs }) };
}

test('VIEW_COOLDOWN_MS é 24 h', () => {
  assert.equal(VIEW_COOLDOWN_MS, 24 * 3600 * 1000);
});

test('isBot: navegador conta; robô, prévia social e UA vazia não contam', () => {
  assert.equal(isBot(UA_HUMANO), false);
  assert.equal(isBot('Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'), true);
  assert.equal(isBot('facebookexternalhit/1.1'), true);
  assert.equal(isBot('WhatsApp/2.0'), true);
  assert.equal(isBot(''), true);
  assert.equal(isBot(null), true);
  assert.equal(isBot(undefined), true);
});

test('primeira view: cria post_views e viewer com os mesmos campos do app (sem e-mail)', async () => {
  const { fs, h } = setup();
  const r = await h.record({ postId: 'p1', visitorId: VISITOR }, UA_HUMANO);
  assert.deepEqual(r, { ok: true, counted: true, reason: null, totalViews: 1 });
  const views = fs.docs.get('post_views/p1');
  assert.equal(views.postId, 'p1');
  assert.equal(views.postTitle, 'Título da matéria');
  assert.equal(views.totalViews, 1);
  assert.equal(views.uniqueViewers, 1);
  assert.ok(views.lastViewedAt instanceof Date);
  const viewer = fs.docs.get(`post_views/p1/viewers/${VISITOR}`);
  assert.equal(viewer.userId, VISITOR);
  assert.equal(viewer.postId, 'p1');
  assert.equal(viewer.postTitle, 'Título da matéria');
  assert.ok(viewer.firstViewedAt instanceof Date);
  assert.ok(viewer.lastViewedAt instanceof Date);
  assert.equal('userEmail' in viewer, false); // anônimo: nunca grava e-mail
  assert.equal('userName' in viewer, false);
});

test('mesmo visitante dentro de 24 h: não conta de novo nem mexe no lastViewedAt', async () => {
  const { fs, h } = setup();
  await h.record({ postId: 'p1', visitorId: VISITOR }, UA_HUMANO);
  const before = fs.docs.get(`post_views/p1/viewers/${VISITOR}`).lastViewedAt;
  const r = await h.record({ postId: 'p1', visitorId: VISITOR }, UA_HUMANO);
  assert.deepEqual(r, { ok: true, counted: false, reason: 'cooldown', totalViews: 1 });
  assert.equal(fs.docs.get('post_views/p1').totalViews, 1);
  assert.equal(fs.docs.get('post_views/p1').uniqueViewers, 1);
  assert.equal(fs.docs.get(`post_views/p1/viewers/${VISITOR}`).lastViewedAt, before);
});

test('depois de 24 h o mesmo visitante conta de novo, sem subir uniqueViewers', async () => {
  const { fs } = setup();
  const h1 = createViewHandlers({ fs, now: () => T0 });
  await h1.record({ postId: 'p1', visitorId: VISITOR }, UA_HUMANO);
  const h2 = createViewHandlers({ fs, now: () => T0 + 25 * 3600 * 1000 });
  const r = await h2.record({ postId: 'p1', visitorId: VISITOR }, UA_HUMANO);
  assert.deepEqual(r, { ok: true, counted: true, reason: null, totalViews: 2 });
  assert.equal(fs.docs.get('post_views/p1').totalViews, 2);
  assert.equal(fs.docs.get('post_views/p1').uniqueViewers, 1);
  assert.equal(fs.docs.get(`post_views/p1/viewers/${VISITOR}`).lastViewedAt.getTime(), T0 + 25 * 3600 * 1000);
});

test('outro visitante: totalViews e uniqueViewers sobem juntos', async () => {
  const { fs, h } = setup();
  await h.record({ postId: 'p1', visitorId: VISITOR }, UA_HUMANO);
  const r = await h.record({ postId: 'p1', visitorId: OUTRO }, UA_HUMANO);
  assert.deepEqual(r, { ok: true, counted: true, reason: null, totalViews: 2 });
  assert.equal(fs.docs.get('post_views/p1').uniqueViewers, 2);
});

test('robô não conta e não toca no Firestore', async () => {
  const { fs, h } = setup();
  for (const ua of ['Mozilla/5.0 (compatible; Googlebot/2.1)', 'facebookexternalhit/1.1', '']) {
    const r = await h.record({ postId: 'p1', visitorId: VISITOR }, ua);
    assert.deepEqual(r, { ok: true, counted: false, reason: 'bot', totalViews: null });
  }
  assert.equal(fs.docs.has('post_views/p1'), false);
});

test('recusa: ids inválidos e matéria inexistente ou não publicada', async () => {
  const { h } = setup();
  await assert.rejects(() => h.record({ postId: 'p1/../x', visitorId: VISITOR }, UA_HUMANO), code('invalid_request'));
  await assert.rejects(() => h.record({ postId: 'p1' }, UA_HUMANO), code('invalid_request'));
  await assert.rejects(() => h.record({ postId: 'p1', visitorId: 'curto' }, UA_HUMANO), code('invalid_request'));
  await assert.rejects(() => h.record({ postId: 'p1', visitorId: 'tem/barra-aqui-12345678' }, UA_HUMANO), code('invalid_request'));
  await assert.rejects(() => h.record({ postId: 'nao-existe', visitorId: VISITOR }, UA_HUMANO), code('not_found'));
  await assert.rejects(() => h.record({ postId: 'p2', visitorId: VISITOR }, UA_HUMANO), code('not_found'));
});

test('doc de views já existente (criado pelo app): soma em cima, sem zerar nada', async () => {
  const { fs, h } = setup({
    'post_views/p1': {
      postId: 'p1', postTitle: 'Título da matéria', totalViews: 5, uniqueViewers: 3,
      lastViewedAt: new Date('2026-12-08T10:00:00Z'),
    },
  });
  const r = await h.record({ postId: 'p1', visitorId: VISITOR }, UA_HUMANO);
  assert.deepEqual(r, { ok: true, counted: true, reason: null, totalViews: 6 });
  assert.equal(fs.docs.get('post_views/p1').uniqueViewers, 4);
  assert.equal(fs.docs.get('post_views/p1').postTitle, 'Título da matéria');
});
