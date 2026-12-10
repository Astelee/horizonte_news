import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/index.js';
import { makeTokenIssuer } from './helpers.js';
import { bytesToBase64, utf8 } from '../src/util.js';

async function setup(envOverrides = {}) {
  const { issue, verifier } = await makeTokenIssuer();
  const calls = { notify: [], billing: [], rtdn: [], xp: [], xpNew: [], views: [] };
  const notify = new Proxy({}, {
    get: (_t, name) => async (caller, body) => {
      calls.notify.push([String(name), caller.uid, body]);
      return { ok: true };
    },
  });
  const billing = {
    async verifyForUser(args) {
      calls.billing.push(args);
      return { ok: true, entitled: true, tier: 'pro' };
    },
    async processToken(args) {
      calls.rtdn.push(args);
      return { handled: true };
    },
  };
  const xp = {
    async like(caller, body) { calls.xp.push([caller.uid, body]); return { ok: true, credited: true }; },
    async read(caller, body) { calls.xpNew.push(['read', caller.uid, body]); return { ok: true, credited: true }; },
    async share(caller, body) { calls.xpNew.push(['share', caller.uid, body]); return { ok: true, credited: true }; },
    async comment(caller, body) { calls.xpNew.push(['comment', caller.uid, body]); return { ok: true, credited: true }; },
    async checkin(caller, body) { calls.xpNew.push(['checkin', caller.uid, body]); return { ok: true, credited: true }; },
    async recover(caller, body) { calls.xpNew.push(['recover', caller.uid, body]); return { ok: true, credited: true }; },
    async online(caller, body) { calls.xpNew.push(['online', caller.uid, body]); return { ok: true, credited: true }; },
    async claim(caller, body) { calls.xpNew.push(['claim', caller.uid, body]); return { ok: true, credited: true }; },
  };
  const views = {
    async record(body, ua) { calls.views.push([body, ua]); return { ok: true, counted: true, totalViews: 1 }; },
  };
  const env = { ANDROID_PACKAGE_NAME: 'com.astelee.horizonte_news', RTDN_SHARED_SECRET: 's3gredo', ...envOverrides };
  const app = createApp({ env, verifyIdToken: verifier, notify, billing, xp, views });
  const post = (path, body, headers = {}) =>
    app(new Request(`https://api.test${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body ?? {}) }));
  const authed = async (path, body, uid = 'userA') => post(path, body, { authorization: `Bearer ${await issue({ sub: uid })}` });
  return { app, post, authed, calls, issue };
}
const pubsub = (obj) => ({ message: { data: bytesToBase64(utf8(JSON.stringify(obj))) } });

test('health informa o que está configurado, sem vazar valores', async () => {
  const { app } = await setup({ ONESIGNAL_REST_API_KEY: 'segredo-os' });
  const res = await app(new Request('https://api.test/v1/health'));
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.deepEqual(body.configured, { onesignal: true, googleServiceAccount: false, rtdn: true });
  assert.equal(JSON.stringify(body).includes('segredo-os'), false);
});

test('sem token → 401; token inválido → 401; rota inexistente → 404; método errado → 405', async () => {
  const { post, app } = await setup();
  assert.equal((await post('/v1/notify/news', { postId: 'x' })).status, 401);
  assert.equal((await post('/v1/notify/news', { postId: 'x' }, { authorization: 'Bearer lixo' })).status, 401);
  assert.equal((await post('/v1/billing/verify', {})).status, 401);
  assert.equal((await post('/v1/nada', {})).status, 404);
  assert.equal((await app(new Request('https://api.test/v1/notify/news'))).status, 405);
});

test('POST /v1/views é público (sem token), recebe o User-Agent e devolve o JSON do handler', async () => {
  const { post, calls } = await setup();
  const res = await post('/v1/views', { postId: 'p1', visitorId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee' },
    { 'user-agent': 'Mozilla/5.0 (Linux; Android 13)' });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, counted: true, totalViews: 1 });
  assert.equal(calls.views.length, 1);
  assert.deepEqual(calls.views[0][0], { postId: 'p1', visitorId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee' });
  assert.equal(calls.views[0][1], 'Mozilla/5.0 (Linux; Android 13)');
});

test('POST /v1/views: JSON inválido → 400; GET → 405', async () => {
  const { post, app } = await setup();
  assert.equal((await post('/v1/views', '{não-json')).status, 400);
  assert.equal((await app(new Request('https://api.test/v1/views'))).status, 405);
});

test('POST /v1/views: limite de 60/min por IP — a 61ª volta 429', async () => {
  const { post } = await setup();
  for (let i = 0; i < 60; i++) {
    assert.equal((await post('/v1/views', { postId: 'p1', visitorId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee' })).status, 200);
  }
  assert.equal((await post('/v1/views', { postId: 'p1', visitorId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee' })).status, 429);
});

test('o uid vem do TOKEN — um uid enviado no corpo é ignorado', async () => {
  const { authed, calls } = await setup();
  const res = await authed('/v1/notify/comment', { kind: 'like', postId: 'p', commentId: 'c', uid: 'adminUid', callerUid: 'adminUid' }, 'userA');
  assert.equal(res.status, 200);
  assert.equal(calls.notify[0][0], 'comment');
  assert.equal(calls.notify[0][1], 'userA');
  const v = await authed('/v1/billing/verify', { productId: 'premium_pro_mensal', purchaseToken: 'x'.repeat(20), uid: 'adminUid' }, 'userB');
  assert.equal(v.status, 200);
  assert.equal(calls.billing[0].uid, 'userB');
});

test('todas as rotas de notificação estão ligadas ao handler certo', async () => {
  const { authed, calls } = await setup();
  for (const route of ['news', 'comment', 'support', 'subscription-request', 'admin', 'tier-tag', 'premium-expiry']) {
    assert.equal((await authed(`/v1/notify/${route}`, {})).status, 200);
  }
  assert.deepEqual(calls.notify.map((c) => c[0]), ['news', 'comment', 'support', 'subscriptionRequest', 'admin', 'tierTag', 'premiumExpiry']);
});

test('JSON inválido → 400 e corpo gigante → 413', async () => {
  const { post, issue } = await setup();
  const headers = { authorization: `Bearer ${await issue({})}` };
  assert.equal((await post('/v1/notify/news', '{nao-json', headers)).status, 400);
  assert.equal((await post('/v1/notify/news', '[1,2]', headers)).status, 400);
  assert.equal((await post('/v1/notify/news', JSON.stringify({ x: 'a'.repeat(30000) }), headers)).status, 413);
});

test('limite de requisições por usuário (429)', async () => {
  const { authed } = await setup();
  let last;
  for (let i = 0; i < 61; i++) last = await authed('/v1/notify/news', {});
  assert.equal(last.status, 429);
  assert.equal((await authed('/v1/notify/news', {}, 'outroUsuario')).status, 200);
});

test('erros do handler viram JSON com o status certo; erro inesperado não vaza detalhes', async () => {
  const { HttpError } = await import('../src/util.js');
  const { verifier, issue } = await makeTokenIssuer();
  const app = createApp({
    env: {},
    verifyIdToken: verifier,
    notify: {
      news: async () => { throw new HttpError(403, 'forbidden', 'Apenas administradores.'); },
      comment: async () => { throw new Error('senha do banco: 1234'); },
    },
    billing: {},
  });
  const headers = { authorization: `Bearer ${await issue({})}`, 'content-type': 'application/json' };
  const call = (route) => app(new Request(`https://api.test/v1/notify/${route}`, { method: 'POST', headers, body: '{}' }));

  const r1 = await call('news');
  assert.equal(r1.status, 403);
  assert.deepEqual(await r1.json(), { ok: false, error: 'forbidden', message: 'Apenas administradores.' });

  const origError = console.error;
  console.error = () => {};
  const r2 = await call('comment');
  console.error = origError;
  assert.equal(r2.status, 500);
  assert.equal(JSON.stringify(await r2.json()).includes('1234'), false);
});

test('RTDN: segredo errado → 401; sem segredo configurado → 503; teste → ok', async () => {
  const { post } = await setup();
  assert.equal((await post('/v1/billing/rtdn?secret=errado', pubsub({ testNotification: {} }))).status, 401);
  assert.equal((await post('/v1/billing/rtdn', pubsub({ testNotification: {} }))).status, 401);
  const ok = await post('/v1/billing/rtdn?secret=s3gredo', pubsub({ packageName: 'com.astelee.horizonte_news', testNotification: { version: '1.0' } }));
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).test, true);
  const semConfig = await setup({ RTDN_SHARED_SECRET: '' });
  assert.equal((await semConfig.post('/v1/billing/rtdn?secret=', pubsub({ testNotification: {} }))).status, 503);
});

test('RTDN: assinatura vai para processToken; reembolso usa forceRevoke; outro pacote é ignorado', async () => {
  const { post, calls } = await setup();
  await post('/v1/billing/rtdn?secret=s3gredo', pubsub({ packageName: 'com.astelee.horizonte_news', subscriptionNotification: { notificationType: 2, purchaseToken: 'tok-1', subscriptionId: 'premium_pro_mensal' } }));
  assert.deepEqual(calls.rtdn[0], { purchaseToken: 'tok-1' });

  await post('/v1/billing/rtdn?secret=s3gredo', pubsub({ packageName: 'com.astelee.horizonte_news', voidedPurchaseNotification: { purchaseToken: 'tok-2', productType: 1 } }));
  assert.deepEqual(calls.rtdn[1], { purchaseToken: 'tok-2', forceRevoke: true });

  const outro = await post('/v1/billing/rtdn?secret=s3gredo', pubsub({ packageName: 'com.outro.app', subscriptionNotification: { purchaseToken: 'tok-3' } }));
  assert.equal((await outro.json()).ignored, 'other_package');
  assert.equal(calls.rtdn.length, 2);

  const compra = await post('/v1/billing/rtdn?secret=s3gredo', pubsub({ packageName: 'com.astelee.horizonte_news', voidedPurchaseNotification: { purchaseToken: 'tok-4', productType: 2 } }));
  assert.equal((await compra.json()).ignored, 'unsupported_notification');
  assert.equal(calls.rtdn.length, 2);
});

test('rota de XP de curtida exige login e usa o uid do token', async () => {
  const { post, authed, calls } = await setup();
  assert.equal((await post('/v1/xp/like', { postId: 'p', commentId: 'c' })).status, 401);
  const res = await authed('/v1/xp/like', { postId: 'p', commentId: 'c', uid: 'alguem' }, 'curtidor');
  assert.equal(res.status, 200);
  assert.equal(calls.xp[0][0], 'curtidor');
});
test('rotas de XP (read/share/comment/checkin/recover/online/mission/claim) exigem login e usam o uid do token', async () => {
  const { post, authed, calls } = await setup();
  for (const route of ['read', 'share', 'comment', 'checkin', 'checkin/recover', 'online', 'mission/claim']) {
    assert.equal((await post(`/v1/xp/${route}`, {})).status, 401);
  }
  const res = await authed('/v1/xp/read', { postId: 'p', uid: 'alguem' }, 'leitor');
  assert.equal(res.status, 200);
  assert.deepEqual(calls.xpNew[0], ['read', 'leitor', { postId: 'p', uid: 'alguem' }]);
  await authed('/v1/xp/share', { postId: 'p' }, 'leitor');
  await authed('/v1/xp/comment', { postId: 'p', commentId: 'c' }, 'leitor');
  await authed('/v1/xp/checkin', { date: '2026-12-09' }, 'leitor');
  await authed('/v1/xp/checkin/recover', { date: '2026-12-08', today: '2026-12-09' }, 'leitor');
  await authed('/v1/xp/online', {}, 'leitor');
  await authed('/v1/xp/mission/claim', { mission: 'articles' }, 'leitor');
  assert.deepEqual(calls.xpNew.map((c) => c[0]), ['read', 'share', 'comment', 'checkin', 'recover', 'online', 'claim']);
  assert.ok(calls.xpNew.every((c) => c[1] === 'leitor'));
  assert.deepEqual(calls.xpNew[5], ['online', 'leitor', {}]);
  assert.deepEqual(calls.xpNew[6], ['claim', 'leitor', { mission: 'articles' }]);
});

test('limite de requisições de XP é um só para todas as /v1/xp/* (60/min por uid)', async () => {
  const { authed } = await setup();
  let last;
  for (let i = 0; i < 60; i++) last = await authed('/v1/xp/read', {});
  assert.equal(last.status, 200);
  assert.equal((await authed('/v1/xp/read', {})).status, 429);
  // /v1/xp/like compartilha o mesmo limitador
  assert.equal((await authed('/v1/xp/like', { postId: 'p', commentId: 'c' })).status, 429);
  // outro usuário não é afetado
  assert.equal((await authed('/v1/xp/read', {}, 'outroUsuario')).status, 200);
});
