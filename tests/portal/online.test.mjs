// Testes do heartbeat de tempo online do portal (online.js).
// Rodar:  TZ=America/Fortaleza node --test tests/portal/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ONLINE_HEARTBEAT_MS, shouldHeartbeat, startOnlineHeartbeat } from '../../public/portal/js/online.js';

test('cadência do batimento: 60 s', () => {
  assert.equal(ONLINE_HEARTBEAT_MS, 60_000);
});

test('shouldHeartbeat: só dispara com aba visível + online + logado', () => {
  assert.equal(shouldHeartbeat({ visible: true, online: true, loggedIn: true }), true);
  assert.equal(shouldHeartbeat({ visible: false, online: true, loggedIn: true }), false); // aba oculta
  assert.equal(shouldHeartbeat({ visible: true, online: false, loggedIn: true }), false); // offline
  assert.equal(shouldHeartbeat({ visible: true, online: true, loggedIn: false }), false); // deslogado
  assert.equal(shouldHeartbeat({ visible: false, online: false, loggedIn: false }), false);
});

function fakeEnv({ visible = true, online = true, loggedIn = true } = {}) {
  const calls = [];
  let timerCb = null;
  let cleared = null;
  return {
    calls,
    get cleared() { return cleared; },
    deps: {
      award: async () => { calls.push('award'); return { ok: true, credited: true }; },
      hasSession: () => loggedIn,
      doc: { visibilityState: visible ? 'visible' : 'hidden' },
      nav: { onLine: online },
      setIntervalFn: (cb) => { timerCb = cb; return 42; },
      clearIntervalFn: (id) => { cleared = id; },
    },
    fireTimer() { timerCb?.(); },
  };
}

test('startOnlineHeartbeat: tick imediato + a cada intervalo, com os guardas', async () => {
  const env = fakeEnv();
  const stop = startOnlineHeartbeat(env.deps);
  await new Promise((r) => setImmediate(r)); // deixa o award (async) rodar
  assert.equal(env.calls.length, 1); // tick imediato
  env.fireTimer();
  await new Promise((r) => setImmediate(r));
  assert.equal(env.calls.length, 2); // tick do intervalo
  stop();
  assert.equal(env.cleared, 42);
});

test('startOnlineHeartbeat: não dispara oculto, offline ou deslogado', async () => {
  for (const opts of [{ visible: false }, { online: false }, { loggedIn: false }]) {
    const env = fakeEnv(opts);
    const stop = startOnlineHeartbeat(env.deps);
    await new Promise((r) => setImmediate(r));
    env.fireTimer();
    await new Promise((r) => setImmediate(r));
    assert.equal(env.calls.length, 0, JSON.stringify(opts));
    stop();
  }
});

test('startOnlineHeartbeat: guarda reavaliado a cada tick (aba que some e volta)', async () => {
  const env = fakeEnv();
  const stop = startOnlineHeartbeat(env.deps);
  await new Promise((r) => setImmediate(r));
  assert.equal(env.calls.length, 1);
  env.deps.doc.visibilityState = 'hidden'; // aba oculta no meio da sessão
  env.fireTimer();
  await new Promise((r) => setImmediate(r));
  assert.equal(env.calls.length, 1); // sem batimento oculto
  env.deps.doc.visibilityState = 'visible';
  env.fireTimer();
  await new Promise((r) => setImmediate(r));
  assert.equal(env.calls.length, 2);
  stop();
});

test('startOnlineHeartbeat: falha do award nunca estoura no tick', async () => {
  const env = fakeEnv();
  env.deps.award = async () => { throw new Error('rede caiu'); };
  const stop = startOnlineHeartbeat(env.deps);
  await new Promise((r) => setImmediate(r));
  env.fireTimer(); // não lança
  await new Promise((r) => setImmediate(r));
  stop();
});
