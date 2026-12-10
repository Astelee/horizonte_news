// Push no navegador (OneSignal Web v16) — espelha a inicialização do app
// (main.dart: OneSignal.initialize + login(uid) como external_id a cada
// authStateChanges, e logout ao sair).
//
// Pré-requisito FORA do código: a plataforma Web precisa existir no
// DASHBOARD do OneSignal (app existente → Settings → Push → Web, Custom
// Code, Site URL exatamente https://horizontenews.app.br, prompts
// automáticos DESLIGADOS) — sem isso o push web não funciona mesmo com o
// código deployado. O aceite do prompt de permissão fica para o teste no
// celular. O manifest.json é pré-requisito no iOS 16.4+ (site na Tela de
// Início).
//
// Diferença em relação ao app: desligar no app NÃO faz opt-out; no portal,
// desligar o interruptor faz optOut() de verdade. O estado do interruptor
// reflete permissão + optedIn do SDK (nunca só localStorage).
// ES module: as funções puras são testáveis em Node; só getOneSignal /
// initOneSignalWeb tocam o SDK global.
export const ONESIGNAL_APP_ID = '999de6a2-1965-4cb0-9558-a0cc8ed39828';
export const ONESIGNAL_SDK_URL = 'https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js';

/** Estado do push a partir da instância do OneSignal (puro, testável).
 *  permissionNative ('default'|'granted'|'denied') distingue "ainda não
 *  perguntado" de "negado". */
export function pushStateFrom(os) {
  if (!os) return { supported: false, permission: false, optedIn: false, permissionNative: 'default' };
  return {
    supported: os.Notifications?.isPushSupported?.() ?? false,
    permission: os.Notifications?.permission === true,
    optedIn: os.User?.PushSubscription?.optedIn === true,
    permissionNative: os.Notifications?.permissionNative || 'default',
  };
}

/** O interruptor fica ligado só com permissão E assinatura ativa. */
export const pushSwitchChecked = (s) => !!(s?.supported && s?.permission && s?.optedIn);

/** Subtítulo do interruptor conforme o estado real do SDK. */
export function pushSwitchSubtitle(s) {
  if (!s.supported) return 'Este navegador não aceita notificações push.';
  if (s.optedIn) return 'Ativadas neste navegador — notícias, comentários e atendimento chegam aqui.';
  if (s.permissionNative === 'denied') return 'Permissão negada neste navegador — libere nas configurações do navegador para ativar.';
  return 'Ative para receber os alertas aqui, sem precisar do app.';
}

let osPromise = null;
/** Resolve a instância do OneSignal quando o SDK carregar (ou null se o
 *  SDK não carregar em 8 s — offline/bloqueado: o interruptor mostra
 *  "navegador sem suporte"). O SDK é carregado pela tag em index.html e
 *  se anuncia em window.OneSignalDeferred. */
export function getOneSignal(win = globalThis, { timeoutMs = 8000 } = {}) {
  if (!osPromise) {
    osPromise = new Promise((resolve) => {
      const w = win || {};
      if (w.OneSignal) return resolve(w.OneSignal);
      const q = (w.OneSignalDeferred ||= []);
      let done = false;
      const finish = (os) => { if (!done) { done = true; resolve(os || null); } };
      q.push((os) => finish(os));
      const t = setTimeout(() => finish(null), timeoutMs);
      // Sem unref(): o timer precisa manter o event loop vivo para promise resolver em Node.
    });
  }
  return osPromise;
}
/** Só para testes: limpa o cache de getOneSignal. */
export function __resetOneSignalForTests() { osPromise = null; }

/** Inicializa o SDK (uma vez) com o appId. Devolve a instância ou null
 *  (SDK ausente ou init recusado — o portal segue sem push). */
export async function initOneSignalWeb({ win = globalThis, appId = ONESIGNAL_APP_ID, timeoutMs = 8000 } = {}) {
  const os = await getOneSignal(win, { timeoutMs });
  if (!os) return null;
  if (os.__hnInit) return os;
  try {
    await os.init({ appId });
    os.__hnInit = true;
    return os;
  } catch { return null; }
}

/** Associa a assinatura web à conta (external_id = uid), como o app faz a
 *  cada authStateChanges. */
export async function oneSignalLogin(uid, os) {
  if (!os || !uid) return false;
  try { await os.login(uid); return true; } catch { return false; }
}

/** Desassocia a assinatura web da conta (ao sair). */
export async function oneSignalLogout(os) {
  if (!os) return false;
  try { await os.logout(); return true; } catch { return false; }
}

/** Pede a permissão do navegador (só quando o usuário liga o interruptor).
 *  Devolve true se concedida. */
export async function requestPushPermission(os) {
  if (!os) return false;
  try { return (await os.Notifications.requestPermission()) === true; } catch { return false; }
}

/** Liga/desliga a assinatura web. Desligar = optOut() de verdade (o app
 *  não faz opt-out ao desligar — o portal faz). */
export async function setPushOptIn(os, on) {
  if (!os) return false;
  try {
    if (on) await os.User.PushSubscription.optIn();
    else await os.User.PushSubscription.optOut();
    return true;
  } catch { return false; }
}

export function isPushSupported(os) {
  try { return os?.Notifications?.isPushSupported?.() ?? false; } catch { return false; }
}
