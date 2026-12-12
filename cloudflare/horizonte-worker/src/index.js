// Horizonte News — API segura (Cloudflare Workers).
//
//   POST /v1/notify/news | comment | support | subscription-request |
//                admin | tier-tag | premium-expiry   (push via OneSignal)
//   POST /v1/xp/like                                   (XP de curtida recebida)
//   POST /v1/xp/read | share | comment | checkin | checkin/recover (XP por ação)
//   POST /v1/xp/online | mission/claim   (tempo online do portal e resgate de missão)
//   POST /v1/views                                (visualização do portal, anônima)
//   POST /v1/visit                                (visita do portal, anônima)
//   POST /v1/billing/verify                            (compra do Google Play)
//   POST /v1/billing/status                            (estado da assinatura do usuário)
//   POST /v1/billing/rtdn?secret=...                   (avisos do Google Play via Pub/Sub)
//   GET  /v1/health
//   Cron (a cada 5 min, [triggers] no wrangler.toml)   (publica rascunhos agendados + push)
//   GET  /noticia/{id}                                 (página do link compartilhado, com prévia)
//   GET  /materia/{id}[/slug]                          (matéria do portal com SEO e prévia sociais)
//   GET  /sitemap.xml | /sitemap-news.xml              (mapas do site para o Google)
//
// O app envia o ID token do Firebase em `Authorization: Bearer ...`.
// Nenhum segredo (OneSignal, conta de serviço) existe no app.

import { createIdTokenVerifier } from './firebaseAuth.js';
import { createGoogleAuth } from './googleAuth.js';
import { createFirestore } from './firestore.js';
import { createOneSignal } from './onesignal.js';
import { createNotifyHandlers } from './notify.js';
import { createBilling, createPlayClient } from './billing.js';
import { createXpHandlers } from './xp.js';
import { createViewHandlers } from './views.js';
import { createVisitHandlers } from './visit.js';
import { createScheduledHandler } from './scheduled.js';
import { createShareHandler } from './share.js';
import { createPortalHandler } from './portal.js';
import { createRateLimiter } from './ratelimit.js';
import { HttpError, jsonResponse, timingSafeEqual, base64ToBytes } from './util.js';

const MAX_BODY_CHARS = 20_000;

const NOTIFY_ROUTES = {
  news: 'news',
  comment: 'comment',
  support: 'support',
  'subscription-request': 'subscriptionRequest',
  admin: 'admin',
  'tier-tag': 'tierTag',
  'premium-expiry': 'premiumExpiry',
};

async function readJson(request) {
  const text = await request.text();
  if (text.length > MAX_BODY_CHARS) throw new HttpError(413, 'too_large', 'Corpo grande demais.');
  if (!text.trim()) return {};
  try {
    const parsed = JSON.parse(text);
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('x');
    return parsed;
  } catch {
    throw new HttpError(400, 'invalid_json', 'JSON inválido.');
  }
}

export function createApp({ env, verifyIdToken, notify, billing, xp = {}, views = {}, visit = {}, share = null, portal = null, scheduled = null, passthrough = (req) => fetch(req), now = () => Date.now() }) {
  const limitNotify = createRateLimiter({ max: 60, windowMs: 60_000, now });
  const limitBilling = createRateLimiter({ max: 20, windowMs: 60_000, now });
  const limitXp = createRateLimiter({ max: 60, windowMs: 60_000, now });
  // Visualizações são anônimas: o limite é por IP (melhor esforço, por instância).
  const limitViews = createRateLimiter({ max: 60, windowMs: 60_000, now });
  // Visitas são anônimas como as views: mesmo limite, por IP.
  const limitVisit = createRateLimiter({ max: 60, windowMs: 60_000, now });

  async function authenticate(request) {
    const header = request.headers.get('authorization') || '';
    const match = /^Bearer\s+(.+)$/i.exec(header);
    if (!match) throw new HttpError(401, 'unauthorized', 'Faça login novamente.');
    return verifyIdToken(match[1].trim());
  }

  async function handleRtdn(request, url) {
    if (!env.RTDN_SHARED_SECRET) throw new HttpError(503, 'not_configured', 'RTDN_SHARED_SECRET não configurado.');
    const secret = url.searchParams.get('secret') || '';
    if (!timingSafeEqual(secret, env.RTDN_SHARED_SECRET)) throw new HttpError(401, 'unauthorized', 'Segredo inválido.');

    const envelope = await readJson(request);
    const b64 = envelope?.message?.data;
    if (typeof b64 !== 'string') throw new HttpError(400, 'invalid_request', 'Mensagem ausente.');
    let message;
    try {
      message = JSON.parse(new TextDecoder().decode(base64ToBytes(b64)));
    } catch {
      throw new HttpError(400, 'invalid_request', 'Mensagem ilegível.');
    }
    if (message.packageName && env.ANDROID_PACKAGE_NAME && message.packageName !== env.ANDROID_PACKAGE_NAME) {
      return { ok: true, ignored: 'other_package' };
    }
    if (message.testNotification) return { ok: true, test: true };

    if (message.subscriptionNotification?.purchaseToken) {
      // tipo 12 = SUBSCRIPTION_REVOKED (revogada/reembolsada): nunca volta a valer
      const revoked = Number(message.subscriptionNotification.notificationType) === 12;
      const r = await billing.processToken({
        purchaseToken: message.subscriptionNotification.purchaseToken,
        ...(revoked ? { forceRevoke: true } : {}),
      });
      return { ok: true, ...r };
    }
    if (message.voidedPurchaseNotification?.purchaseToken && Number(message.voidedPurchaseNotification.productType) === 1) {
      const r = await billing.processToken({
        purchaseToken: message.voidedPurchaseNotification.purchaseToken,
        forceRevoke: true,
      });
      return { ok: true, ...r };
    }
    return { ok: true, ignored: 'unsupported_notification' };
  }

  async function handle(request) {
    try {
      const url = new URL(request.url);
      const path = url.pathname.replace(/\/+$/, '');

      if (request.method === 'GET' && path === '/v1/health') {
        return jsonResponse({
          ok: true,
          configured: {
            onesignal: !!env.ONESIGNAL_REST_API_KEY,
            googleServiceAccount: !!env.GOOGLE_SERVICE_ACCOUNT_JSON,
            rtdn: !!env.RTDN_SHARED_SECRET,
          },
        });
      }
      // Arquivos estáticos dentro de /noticia/ (ex.: /noticia/icon.png, usado como logo do portal e
      // imagem de prévia) NÃO são matérias: seguem direto para o Firebase Hosting.
      if ((request.method === 'GET' || request.method === 'HEAD') && /^\/noticia\/[^/]+\.[A-Za-z0-9]{2,5}$/.test(path)) {
        return passthrough(request);
      }
      const shareMatch = /^\/noticia\/([^/]+)$/.exec(path);
      if (shareMatch && share && (request.method === 'GET' || request.method === 'HEAD')) {
        let postId = shareMatch[1];
        try { postId = decodeURIComponent(postId); } catch { /* id inválido cai na página genérica */ }
        return share(request, postId);
      }
      if (portal && (request.method === 'GET' || request.method === 'HEAD')) {
        const page = await portal(request, path);
        if (page) return page;
      }
      if (request.method !== 'POST') throw new HttpError(405, 'method_not_allowed', 'Método não permitido.');

      if (path === '/v1/billing/rtdn') return jsonResponse(await handleRtdn(request, url));

      if (path === '/v1/billing/verify') {
        const caller = await authenticate(request);
        limitBilling(caller.uid);
        const body = await readJson(request);
        const result = await billing.verifyForUser({
          uid: caller.uid,
          productId: body.productId,
          purchaseToken: body.purchaseToken,
        });
        return jsonResponse(result);
      }

      if (path === '/v1/billing/status') {
        const caller = await authenticate(request);
        limitBilling(caller.uid);
        return jsonResponse(await billing.statusForUser(caller.uid));
      }

      if (path === '/v1/xp/like') {
        const caller = await authenticate(request);
        limitXp(caller.uid);
        return jsonResponse(await xp.like(caller, await readJson(request)));
      }

      if (path === '/v1/xp/read') {
        const caller = await authenticate(request);
        limitXp(caller.uid);
        return jsonResponse(await xp.read(caller, await readJson(request)));
      }

      if (path === '/v1/xp/share') {
        const caller = await authenticate(request);
        limitXp(caller.uid);
        return jsonResponse(await xp.share(caller, await readJson(request)));
      }

      if (path === '/v1/xp/comment') {
        const caller = await authenticate(request);
        limitXp(caller.uid);
        return jsonResponse(await xp.comment(caller, await readJson(request)));
      }

      if (path === '/v1/xp/checkin') {
        const caller = await authenticate(request);
        limitXp(caller.uid);
        return jsonResponse(await xp.checkin(caller, await readJson(request)));
      }

      if (path === '/v1/xp/checkin/recover') {
        const caller = await authenticate(request);
        limitXp(caller.uid);
        return jsonResponse(await xp.recover(caller, await readJson(request)));
      }

      if (path === '/v1/xp/online') {
        const caller = await authenticate(request);
        limitXp(caller.uid);
        return jsonResponse(await xp.online(caller, await readJson(request)));
      }

      if (path === '/v1/xp/mission/claim') {
        const caller = await authenticate(request);
        limitXp(caller.uid);
        return jsonResponse(await xp.claim(caller, await readJson(request)));
      }

      // Visualização do portal: pública (sem login) e anônima — o dedupe é
      // por visitorId no corpo e o anti-robô é pelo User-Agent (ver views.js).
      if (path === '/v1/views') {
        limitViews(request.headers.get('cf-connecting-ip') || 'unknown');
        const body = await readJson(request);
        return jsonResponse(await views.record(body, request.headers.get('user-agent') || ''));
      }

      // Visita do portal: pública (sem login) e anônima — o dedupe é
      // por visitorId no corpo e o anti-robô é pelo User-Agent (ver visit.js).
      if (path === '/v1/visit') {
        limitVisit(request.headers.get('cf-connecting-ip') || 'unknown');
        const body = await readJson(request);
        return jsonResponse(await visit.record(body, request.headers.get('user-agent') || ''));
      }

      const notifyMatch = /^\/v1\/notify\/([a-z-]+)$/.exec(path);
      if (notifyMatch && NOTIFY_ROUTES[notifyMatch[1]]) {
        const caller = await authenticate(request);
        limitNotify(caller.uid);
        const body = await readJson(request);
        const result = await notify[NOTIFY_ROUTES[notifyMatch[1]]](caller, body);
        return jsonResponse(result);
      }

      throw new HttpError(404, 'not_found', 'Rota inexistente.');
    } catch (e) {
      if (e instanceof HttpError) {
        return jsonResponse({ ok: false, error: e.code, message: e.message }, e.status);
      }
      // Erro inesperado: não vaza detalhes internos.
      console.error('Erro inesperado', e);
      return jsonResponse({ ok: false, error: 'internal_error', message: 'Erro interno.' }, 500);
    }
  };
  // O handler do cron (scheduled.js) viaja junto com o app para o export
  // default poder chamá-lo; null nos testes que não passam o cron.
  handle.scheduled = scheduled;
  return handle;
}

function createDefaultApp(env) {
  const getToken = createGoogleAuth({ serviceAccountJson: env.GOOGLE_SERVICE_ACCOUNT_JSON });
  const fs = createFirestore({ projectId: env.FIREBASE_PROJECT_ID, getToken });
  const onesignal = createOneSignal({ appId: env.ONESIGNAL_APP_ID, apiKey: env.ONESIGNAL_REST_API_KEY });
  const play = createPlayClient({ packageName: env.ANDROID_PACKAGE_NAME, getToken });
  const notify = createNotifyHandlers({ fs, onesignal });
  return createApp({
    env,
    verifyIdToken: createIdTokenVerifier({ projectId: env.FIREBASE_PROJECT_ID }),
    notify,
    billing: createBilling({ fs, play }),
    xp: createXpHandlers({ fs }),
    views: createViewHandlers({ fs }),
    visit: createVisitHandlers({ fs }),
    share: createShareHandler({ fs, env }),
    portal: createPortalHandler({ fs, env }),
    scheduled: createScheduledHandler({ fs, sendNewsPush: notify.sendNewsPush }),
  });
}

let cachedApp = null;

export default {
  async fetch(request, env) {
    if (!cachedApp) cachedApp = createDefaultApp(env);
    return cachedApp(request);
  },
  // Cron de agendamento (ver [triggers] no wrangler.toml): publica os
  // rascunhos cujo scheduledAt venceu e dispara o push de cada um.
  async scheduled(event, env, ctx) {
    if (!cachedApp) cachedApp = createDefaultApp(env);
    if (cachedApp.scheduled) {
      const run = cachedApp.scheduled(event);
      if (ctx?.waitUntil) ctx.waitUntil(run);
      await run;
    }
  },
};