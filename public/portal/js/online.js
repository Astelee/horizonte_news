// Heartbeat de tempo online do portal — 2 XP por minuto completo, sem
// multiplicador (igual ao app, mas no servidor: POST /v1/xp/online).
// Sem acumulador local de segundos: o servidor deriva o tempo de
// users_xp.onlineSync.lastAtMs e desconta o que o app creditou no
// intervalo, então app e portal abertos juntos não ganham o mesmo
// minuto duas vezes. O batimento só dispara com a aba visível, online e
// com sessão — aba oculta/offline pausa sozinho. 1 req/min por usuário
// (o limite de XP é 60/min). Fire-and-forget: falha nunca quebra a página.
// Módulo ES puro (sem DOM global na importação): documento, navegador e
// timers são lidos na hora de iniciar e podem ser injetados (testes).
import { hasSessionHint } from './firebase.js';
import { awardOnline } from './xp.js';

/** Cadência do batimento: 60 s. */
export const ONLINE_HEARTBEAT_MS = 60_000;

/** Pode disparar o batimento agora? Aba visível + online + sessão. */
export function shouldHeartbeat({ visible, online, loggedIn }) {
  return visible === true && online === true && loggedIn === true;
}

/** Inicia o batimento (um tick imediato + a cada `intervalMs`) e devolve
 *  a função de parar. O tick imediato ancora o relógio no servidor
 *  (primeira chamada: crédito 0) para o próximo já poder pagar. */
export function startOnlineHeartbeat(deps = {}) {
  const {
    award = awardOnline,
    intervalMs = ONLINE_HEARTBEAT_MS,
    hasSession = hasSessionHint,
    doc = globalThis.document,
    nav = globalThis.navigator,
    setIntervalFn = setInterval,
    clearIntervalFn = clearInterval,
  } = deps;
  const tick = () => {
    if (!shouldHeartbeat({
      visible: doc?.visibilityState === 'visible',
      online: nav?.onLine !== false,
      loggedIn: hasSession(),
    })) return;
    try {
      const p = award();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch { /* sem XP desta vez: a página continua íntegra */ }
  };
  tick();
  const timer = setIntervalFn(tick, intervalMs);
  return () => { if (timer != null) clearIntervalFn(timer); };
}
