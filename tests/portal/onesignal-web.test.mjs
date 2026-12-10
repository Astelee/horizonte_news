// Testes do push no navegador (item 6 — OneSignal Web v16).
// Cobre o estado do interruptor (permissão + optedIn), login/logout,
// permissão, optIn/optOut e a inicialização — tudo com um OneSignal falso
// (sem SDK, sem rede). O passo do dashboard do OneSignal NÃO é código e
// fica para o Diego (ver onesignal-web.js).
// Rodar:  TZ=America/Fortaleza node --test tests/portal/onesignal-web.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ONESIGNAL_APP_ID, ONESIGNAL_SDK_URL,
  pushStateFrom, pushSwitchChecked, pushSwitchSubtitle,
  getOneSignal, initOneSignalWeb, oneSignalLogin, oneSignalLogout,
  requestPushPermission, setPushOptIn, isPushSupported, __resetOneSignalForTests,
} from '../../public/portal/js/onesignal-web.js';

function fakeOs({ supported = true, permission = false, optedIn = false, permissionNative = 'default', grant = true } = {}) {
  const calls = [];
  const os = {
    calls,
    Notifications: {
      isPushSupported: () => supported,
      permission,
      permissionNative,
      requestPermission: async () => { calls.push('requestPermission'); return grant; },
    },
    User: {
      PushSubscription: {
        optedIn,
        optIn: async () => { calls.push('optIn'); os.User.PushSubscription.optedIn = true; },
        optOut: async () => { calls.push('optOut'); os.User.PushSubscription.optedIn = false; },
      },
    },
    login: async (uid) => { calls.push(['login', uid]); },
    logout: async () => { calls.push('logout'); },
    init: async ({ appId }) => { calls.push(['init', appId]); },
  };
  return os;
}

test('constantes: mesmo App ID do app/Worker e SDK v16 da OneSignal', () => {
  assert.equal(ONESIGNAL_APP_ID, '999de6a2-1965-4cb0-9558-a0cc8ed39828');
  assert.equal(ONESIGNAL_SDK_URL, 'https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js');
});

test('pushStateFrom: lê supported/permission/optedIn/permissionNative; sem SDK é tudo falso', () => {
  assert.deepEqual(pushStateFrom(null), { supported: false, permission: false, optedIn: false, permissionNative: 'default' });
  assert.deepEqual(pushStateFrom(fakeOs({ supported: true, permission: true, optedIn: true, permissionNative: 'granted' })),
    { supported: true, permission: true, optedIn: true, permissionNative: 'granted' });
  assert.deepEqual(pushStateFrom(fakeOs({ supported: false })), { supported: false, permission: false, optedIn: false, permissionNative: 'default' });
});

test('pushSwitchChecked: ligado só com permissão E assinatura ativa', () => {
  assert.equal(pushSwitchChecked({ supported: true, permission: true, optedIn: true }), true);
  assert.equal(pushSwitchChecked({ supported: true, permission: true, optedIn: false }), false);
  assert.equal(pushSwitchChecked({ supported: true, permission: false, optedIn: false }), false);
  assert.equal(pushSwitchChecked({ supported: false, permission: true, optedIn: true }), false);
  assert.equal(pushSwitchChecked(null), false);
});

test('pushSwitchSubtitle: sem suporte, ativo, negado e ainda não perguntado', () => {
  assert.match(pushSwitchSubtitle({ supported: false }), /não aceita/);
  assert.match(pushSwitchSubtitle({ supported: true, optedIn: true }), /Ativadas neste navegador/);
  assert.match(pushSwitchSubtitle({ supported: true, optedIn: false, permissionNative: 'denied' }), /negada/);
  assert.match(pushSwitchSubtitle({ supported: true, optedIn: false, permissionNative: 'default' }), /Ative para receber/);
});

test('oneSignalLogin/logout: external_id = uid; sem SDK ou sem uid devolve false', async () => {
  const os = fakeOs();
  assert.equal(await oneSignalLogin('u1', os), true);
  assert.deepEqual(os.calls, [['login', 'u1']]);
  assert.equal(await oneSignalLogout(os), true);
  assert.equal(os.calls.at(-1), 'logout');
  assert.equal(await oneSignalLogin('u1', null), false);
  assert.equal(await oneSignalLogin('', os), false);
  assert.equal(await oneSignalLogout(null), false);
  const failing = fakeOs();
  failing.login = async () => { throw new Error('x'); };
  assert.equal(await oneSignalLogin('u1', failing), false);
});

test('requestPushPermission: true só quando o navegador concede', async () => {
  assert.equal(await requestPushPermission(fakeOs({ grant: true })), true);
  assert.equal(await requestPushPermission(fakeOs({ grant: false })), false);
  assert.equal(await requestPushPermission(null), false);
  const failing = fakeOs();
  failing.Notifications.requestPermission = async () => { throw new Error('x'); };
  assert.equal(await requestPushPermission(failing), false);
});

test('setPushOptIn: ligar faz optIn, desligar faz optOut() de verdade', async () => {
  const os = fakeOs();
  assert.equal(await setPushOptIn(os, true), true);
  assert.equal(os.calls.at(-1), 'optIn');
  assert.equal(os.User.PushSubscription.optedIn, true);
  assert.equal(await setPushOptIn(os, false), true);
  assert.equal(os.calls.at(-1), 'optOut');
  assert.equal(os.User.PushSubscription.optedIn, false);
  assert.equal(await setPushOptIn(null, true), false);
  const failing = fakeOs();
  failing.User.PushSubscription.optIn = async () => { throw new Error('x'); };
  assert.equal(await setPushOptIn(failing, true), false);
});

test('isPushSupported: false sem SDK ou sem o método', () => {
  assert.equal(isPushSupported(fakeOs({ supported: true })), true);
  assert.equal(isPushSupported(fakeOs({ supported: false })), false);
  assert.equal(isPushSupported(null), false);
  assert.equal(isPushSupported({}), false);
});

test('getOneSignal: SDK já carregado resolve na hora; deferred resolve ao executar', async () => {
  __resetOneSignalForTests();
  const os = fakeOs();
  assert.equal(await getOneSignal({ OneSignal: os }), os);
  __resetOneSignalForTests();
  const win = { OneSignalDeferred: [] };
  const p = getOneSignal(win);
  assert.equal(win.OneSignalDeferred.length, 1);
  win.OneSignalDeferred[0](os);
  assert.equal(await p, os);
  __resetOneSignalForTests();
});

test('initOneSignalWeb: init uma vez com o appId; segunda chamada não re-inicializa', async () => {
  __resetOneSignalForTests();
  const os = fakeOs();
  const got = await initOneSignalWeb({ win: { OneSignal: os } });
  assert.equal(got, os);
  assert.deepEqual(os.calls.filter((c) => Array.isArray(c)), [['init', ONESIGNAL_APP_ID]]);
  assert.equal(os.__hnInit, true);
  const again = await initOneSignalWeb({ win: { OneSignal: os } });
  assert.equal(again, os);
  assert.equal(os.calls.filter((c) => Array.isArray(c) && c[0] === 'init').length, 1);
  __resetOneSignalForTests();
  // SDK não carrega: null após o timeout (aqui curto, só para o teste).
  assert.equal(await initOneSignalWeb({ win: { OneSignal: null, OneSignalDeferred: [] }, timeoutMs: 50 }), null);
});
