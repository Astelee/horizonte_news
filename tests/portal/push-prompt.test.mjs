import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PUSH_PROMPT_COOLDOWN_MS,
  PUSH_PROMPT_DELAY_MS,
  PUSH_PROMPT_DISMISSED_KEY,
  activatePushNotifications,
  dismissPushPrompt,
  initPushPrompt,
  isPushPromptDismissed,
  isPushPromptRouteExcluded,
  pushPromptHtml,
  shouldShowPushPrompt,
} from '../../public/portal/js/push-prompt.js';

const NOW = Date.UTC(2026, 11, 11, 22, 57, 0);
const readyState = { supported: true, permission: false, optedIn: false, permissionNative: 'default' };

function fakeStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    values,
  };
}

test('shouldShowPushPrompt: mostra para navegador suportado que ainda não decidiu', () => {
  assert.equal(shouldShowPushPrompt({ state: readyState, pathname: '/', storage: fakeStorage(), now: NOW }), true);
  assert.equal(shouldShowPushPrompt({ state: readyState, pathname: '/noticia/exemplo', storage: fakeStorage(), now: NOW }), true);
});

test('shouldShowPushPrompt: não mostra sem suporte, já assinante ou após decisão no navegador', () => {
  const storage = fakeStorage();
  assert.equal(shouldShowPushPrompt({ state: { ...readyState, supported: false }, pathname: '/', storage, now: NOW }), false);
  assert.equal(shouldShowPushPrompt({ state: { ...readyState, optedIn: true }, pathname: '/', storage, now: NOW }), false);
  assert.equal(shouldShowPushPrompt({ state: { ...readyState, permissionNative: 'denied' }, pathname: '/', storage, now: NOW }), false);
  // Permissão concedida sem assinatura pode ser desligamento nas
  // Configurações; o aviso respeita essa escolha.
  assert.equal(shouldShowPushPrompt({
    state: { ...readyState, permission: true, permissionNative: 'granted' },
    pathname: '/', storage, now: NOW,
  }), false);
  assert.equal(shouldShowPushPrompt({ state: null, pathname: '/', storage, now: NOW }), false);
});

test('rotas excluídas: configurações e autenticação não são interrompidas', () => {
  for (const path of ['/configuracoes', '/entrar', '/cadastro', '/completar-perfil', '/entrar/']) {
    assert.equal(isPushPromptRouteExcluded(path), true, path);
    assert.equal(shouldShowPushPrompt({ state: readyState, pathname: path, storage: fakeStorage(), now: NOW }), false, path);
  }
  assert.equal(isPushPromptRouteExcluded('/'), false);
  assert.equal(isPushPromptRouteExcluded('/categoria/horizonte'), false);
});

test('cooldown: Agora não esconde por 7 dias e depois permite perguntar de novo', () => {
  const storage = fakeStorage();
  assert.equal(dismissPushPrompt(storage, NOW), true);
  assert.equal(storage.values.get(PUSH_PROMPT_DISMISSED_KEY), String(NOW));
  assert.equal(isPushPromptDismissed(storage, NOW + PUSH_PROMPT_COOLDOWN_MS - 1), true);
  assert.equal(shouldShowPushPrompt({ state: readyState, pathname: '/', storage, now: NOW + 1000 }), false);
  assert.equal(isPushPromptDismissed(storage, NOW + PUSH_PROMPT_COOLDOWN_MS), false);
  assert.equal(shouldShowPushPrompt({
    state: readyState, pathname: '/', storage, now: NOW + PUSH_PROMPT_COOLDOWN_MS,
  }), true);
});

test('markup: card tem título, explicação e os botões Ativar/Agora não', () => {
  const html = pushPromptHtml();
  assert.match(html, /Receba as notícias de Horizonte em primeira mão/);
  assert.match(html, /data-push-prompt-activate[^>]*>Ativar notificações<\/button>/);
  assert.match(html, /data-push-prompt-dismiss[^>]*>Agora não<\/button>/);
});

test('ativar: pede permissão e só faz opt-in depois da concessão', async () => {
  const calls = [];
  const push = {
    requestPushPermission: async (os) => { calls.push(['permission', os]); return true; },
    setPushOptIn: async (os, on) => { calls.push(['optIn', os, on]); return true; },
  };
  assert.equal(await activatePushNotifications('os-fake', push), true);
  assert.deepEqual(calls, [['permission', 'os-fake'], ['optIn', 'os-fake', true]]);
});

test('ativar: permissão negada não faz opt-in', async () => {
  let optIns = 0;
  const push = {
    requestPushPermission: async () => false,
    setPushOptIn: async () => { optIns += 1; return true; },
  };
  assert.equal(await activatePushNotifications('os-fake', push), false);
  assert.equal(optIns, 0);
  assert.equal(await activatePushNotifications(null, push), false);
});

function fakeButton() {
  return {
    disabled: false,
    textContent: '',
    listener: null,
    addEventListener(type, listener) { if (type === 'click') this.listener = listener; },
    async click() { await this.listener?.(); },
  };
}

function fakeDom() {
  const activate = fakeButton();
  const dismiss = fakeButton();
  const card = {
    className: '',
    innerHTML: '',
    removed: false,
    classes: new Set(),
    classList: { add: (name) => card.classes.add(name) },
    setAttribute() {},
    querySelector(selector) {
      if (selector.includes('activate')) return activate;
      if (selector.includes('dismiss')) return dismiss;
      return null;
    },
    remove() { card.removed = true; },
  };
  const appended = [];
  const document = {
    body: { appendChild: (el) => appended.push(el) },
    createElement: () => card,
    querySelector: () => appended.find((el) => !el.removed) || null,
  };
  return { document, card, activate, dismiss, appended };
}

test('initPushPrompt: agenda por 4 s, monta o card e Ativar usa o fluxo do interruptor', async () => {
  const dom = fakeDom();
  const timers = [];
  const calls = [];
  const push = {
    initOneSignalWeb: async () => 'os-fake',
    pushStateFrom: () => readyState,
    requestPushPermission: async () => { calls.push('permission'); return true; },
    setPushOptIn: async (os, on) => { calls.push(['optIn', os, on]); return true; },
  };

  initPushPrompt({
    document: dom.document,
    location: { pathname: '/' },
    storage: fakeStorage(),
    now: () => NOW,
    setTimeout: (fn, delay) => { timers.push({ fn, delay }); return timers.length; },
    loadPush: async () => push,
  });

  assert.equal(timers.length, 1);
  assert.equal(timers[0].delay, PUSH_PROMPT_DELAY_MS);
  await timers[0].fn();
  assert.equal(dom.appended.length, 1);
  assert.match(dom.card.innerHTML, /Ativar notificações/);

  await dom.activate.click();
  assert.deepEqual(calls, ['permission', ['optIn', 'os-fake', true]]);
  assert.equal(dom.card.classes.has('hn-push-prompt--leaving'), true);
  assert.equal(timers.at(-1).delay, 250);
  timers.at(-1).fn();
  assert.equal(dom.card.removed, true);
});

test('initPushPrompt: Agora não grava o cooldown e fecha o card', async () => {
  const dom = fakeDom();
  const storage = fakeStorage();
  const timers = [];
  const push = {
    initOneSignalWeb: async () => 'os-fake',
    pushStateFrom: () => readyState,
    requestPushPermission: async () => true,
    setPushOptIn: async () => true,
  };

  initPushPrompt({
    document: dom.document,
    location: { pathname: '/categoria/horizonte' },
    storage,
    now: () => NOW,
    setTimeout: (fn, delay) => { timers.push({ fn, delay }); return timers.length; },
    loadPush: async () => push,
  });
  await timers[0].fn();
  await dom.dismiss.click();
  assert.equal(storage.values.get(PUSH_PROMPT_DISMISSED_KEY), String(NOW));
  assert.equal(dom.card.classes.has('hn-push-prompt--leaving'), true);
});

test('initPushPrompt: rota excluída nem carrega o OneSignal', async () => {
  const dom = fakeDom();
  const timers = [];
  let loads = 0;
  initPushPrompt({
    document: dom.document,
    location: { pathname: '/configuracoes' },
    storage: fakeStorage(),
    now: () => NOW,
    setTimeout: (fn, delay) => { timers.push({ fn, delay }); return timers.length; },
    loadPush: async () => { loads += 1; return {}; },
  });
  await timers[0].fn();
  assert.equal(loads, 0);
  assert.equal(dom.appended.length, 0);
});
