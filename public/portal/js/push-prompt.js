// Aviso suave de notificações do portal.
//
// O site pergunta primeiro, com um card próprio. O pedido oficial do
// navegador só aparece se a pessoa tocar em "Ativar notificações": essa
// permissão é de uma chance só e não deve ser disparada na entrada.
// A ativação reutiliza exatamente o fluxo do interruptor de
// /configuracoes (requestPushPermission + setPushOptIn, em
// onesignal-web.js); este módulo não cria uma assinatura paralela.

export const PUSH_PROMPT_DELAY_MS = 4000;
export const PUSH_PROMPT_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;
export const PUSH_PROMPT_DISMISSED_KEY = 'hn:push-prompt-dismissed-at';
export const PUSH_PROMPT_EXCLUDED_ROUTES = [
  '/configuracoes',
  '/entrar',
  '/cadastro',
  '/completar-perfil',
];

function normalizePathname(pathname) {
  const path = String(pathname || '/').split(/[?#]/, 1)[0] || '/';
  return path.length > 1 ? path.replace(/\/+$/, '') : path;
}

/** Rotas em que o aviso não deve interromper a pessoa. */
export function isPushPromptRouteExcluded(pathname) {
  return PUSH_PROMPT_EXCLUDED_ROUTES.includes(normalizePathname(pathname));
}

function readDismissedAt(storage) {
  try {
    const value = Number(storage?.getItem?.(PUSH_PROMPT_DISMISSED_KEY));
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

/** Verdadeiro enquanto o "Agora não" ainda estiver no período de espera. */
export function isPushPromptDismissed(storage, now = Date.now()) {
  const dismissedAt = readDismissedAt(storage);
  return dismissedAt != null && now - dismissedAt < PUSH_PROMPT_COOLDOWN_MS;
}

/** Grava a dispensa para o aviso não voltar a cada entrada. */
export function dismissPushPrompt(storage, now = Date.now()) {
  try {
    storage?.setItem?.(PUSH_PROMPT_DISMISSED_KEY, String(now));
    return true;
  } catch {
    return false;
  }
}

/**
 * Decide se o card pode aparecer.
 *
 * Só pergunta a quem ainda não decidiu no navegador
 * (permissionNative === 'default'). Quem já ativou não precisa do aviso;
 * quem negou não pode ser perguntado de novo pelo site; e quem concedeu a
 * permissão mas está sem assinatura pode ter desligado nas Configurações,
 * então essa escolha também é respeitada.
 */
export function shouldShowPushPrompt({ state, pathname = '/', storage = null, now = Date.now() } = {}) {
  if (!state?.supported || state.optedIn) return false;
  if (state.permissionNative !== 'default') return false;
  if (isPushPromptRouteExcluded(pathname)) return false;
  if (isPushPromptDismissed(storage, now)) return false;
  return true;
}

/** Markup do card (puro, testável). */
export function pushPromptHtml() {
  return `<div class="hn-push-prompt__icon" aria-hidden="true">
      <svg viewBox="0 0 24 24" focusable="false"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10.3 21a2 2 0 0 0 3.4 0"/></svg>
    </div>
    <div class="hn-push-prompt__body">
      <strong>Receba as notícias de Horizonte em primeira mão</strong>
      <p>Ative as notificações para saber das notícias importantes assim que forem publicadas.</p>
      <div class="hn-push-prompt__actions">
        <button class="hn-push-prompt__activate" type="button" data-push-prompt-activate>Ativar notificações</button>
        <button class="hn-push-prompt__dismiss" type="button" data-push-prompt-dismiss>Agora não</button>
      </div>
    </div>`;
}

/**
 * Mesmo fluxo do interruptor de Configurações: primeiro a permissão do
 * navegador; só com ela concedida, o opt-in da assinatura web.
 */
export async function activatePushNotifications(os, push) {
  if (!os || !push) return false;
  const granted = await push.requestPushPermission(os);
  if (!granted) return false;
  return push.setPushOptIn(os, true);
}

function defaultStorage() {
  try { return globalThis.localStorage; } catch { return null; }
}

/**
 * Agenda o aviso para poucos segundos depois da entrada.
 * As dependências são injetáveis para os testes rodarem sem SDK real.
 */
export function initPushPrompt(deps = {}) {
  const doc = deps.document ?? globalThis.document;
  const loc = deps.location ?? globalThis.location;
  const storage = deps.storage ?? defaultStorage();
  const schedule = deps.setTimeout ?? globalThis.setTimeout;
  const now = deps.now ?? (() => Date.now());
  const loadPush = deps.loadPush ?? (() => import('./onesignal-web.js'));
  if (!doc?.body || typeof schedule !== 'function') return null;

  return schedule(async () => {
    if (doc.querySelector?.('.hn-push-prompt')) return;
    if (isPushPromptRouteExcluded(loc?.pathname)) return;
    if (isPushPromptDismissed(storage, now())) return;

    let push;
    let os;
    try {
      push = await loadPush();
      os = await push.initOneSignalWeb();
    } catch {
      return;
    }
    if (!os) return;

    const state = push.pushStateFrom(os);
    if (!shouldShowPushPrompt({ state, pathname: loc?.pathname, storage, now: now() })) return;
    if (doc.querySelector?.('.hn-push-prompt')) return;

    const card = doc.createElement('section');
    card.className = 'hn-push-prompt';
    card.setAttribute?.('role', 'dialog');
    card.setAttribute?.('aria-label', 'Ativar notificações do Horizonte News');
    card.setAttribute?.('aria-live', 'polite');
    card.innerHTML = pushPromptHtml();
    doc.body.appendChild(card);

    const activateButton = card.querySelector?.('[data-push-prompt-activate]');
    const dismissButton = card.querySelector?.('[data-push-prompt-dismiss]');
    let closing = false;
    const close = () => {
      if (closing) return;
      closing = true;
      card.classList?.add('hn-push-prompt--leaving');
      schedule(() => card.remove?.(), 250);
    };

    dismissButton?.addEventListener?.('click', () => {
      dismissPushPrompt(storage, now());
      close();
    });
    activateButton?.addEventListener?.('click', async () => {
      if (activateButton.disabled) return;
      activateButton.disabled = true;
      if (dismissButton) dismissButton.disabled = true;
      activateButton.textContent = 'Ativando…';
      try {
        await activatePushNotifications(os, push);
      } catch {
        // O fluxo de onesignal-web.js já trata as falhas do SDK; aqui só
        // garantimos que o card feche mesmo diante de um erro inesperado.
      } finally {
        close();
      }
    });
  }, PUSH_PROMPT_DELAY_MS);
}
