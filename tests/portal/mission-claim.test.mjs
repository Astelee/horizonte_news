// Testes do resgate de missão no perfil (auth-ui.js handleMissionClaim).
// Rodar:  node --test tests/portal/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleMissionClaim } from '../../public/portal/js/auth-ui.js';

function fakeButton(mission = 'articles') {
  return { dataset: { mission }, disabled: false };
}

test('resgate com sucesso: toast com o XP e botão fica desabilitado até o repaint', async () => {
  const btn = fakeButton('articles');
  const toasts = [];
  const ok = await handleMissionClaim(btn, {
    claim: async (mission) => {
      assert.equal(mission, 'articles');
      return { ok: true, credited: true, xp: 25, mission, totalXp: 125, level: 3 };
    },
    toast: (msg) => toasts.push(msg),
  });
  assert.equal(ok, true);
  assert.deepEqual(toasts, ['+25 XP resgatado!']);
  assert.equal(btn.disabled, true); // o repaint via watchXpProfile troca o botão pelo selo
});

test('já resgatada: avisa e reabilita o botão', async () => {
  const btn = fakeButton('comments');
  const toasts = [];
  const ok = await handleMissionClaim(btn, {
    claim: async () => ({ ok: true, credited: false, reason: 'already_claimed' }),
    toast: (msg) => toasts.push(msg),
  });
  assert.equal(ok, false);
  assert.deepEqual(toasts, ['Recompensa já resgatada.']);
  assert.equal(btn.disabled, false);
});

test('já resgatada (ledger): mesmo aviso', async () => {
  const btn = fakeButton('shares');
  const toasts = [];
  await handleMissionClaim(btn, {
    claim: async () => ({ ok: true, credited: false, reason: 'already_credited' }),
    toast: (msg) => toasts.push(msg),
  });
  assert.deepEqual(toasts, ['Recompensa já resgatada.']);
  assert.equal(btn.disabled, false);
});

test('ainda não concluída: avisa e reabilita', async () => {
  const btn = fakeButton('minutes');
  const toasts = [];
  await handleMissionClaim(btn, {
    claim: async () => ({ ok: true, credited: false, reason: 'not_completed' }),
    toast: (msg) => toasts.push(msg),
  });
  assert.deepEqual(toasts, ['Missão ainda não concluída.']);
  assert.equal(btn.disabled, false);
});

test('sem conexão (null) ou erro: avisa e reabilita', async () => {
  for (const claim of [async () => null, async () => { throw new Error('rede'); }]) {
    const btn = fakeButton('articles');
    const toasts = [];
    const ok = await handleMissionClaim(btn, { claim, toast: (msg) => toasts.push(msg) });
    assert.equal(ok, false);
    assert.deepEqual(toasts, ['Sem conexão. Tente novamente.']);
    assert.equal(btn.disabled, false);
  }
});

test('botão já desabilitado ou sem missão: não chama o endpoint', async () => {
  let calls = 0;
  const busy = fakeButton('articles');
  busy.disabled = true;
  assert.equal(await handleMissionClaim(busy, { claim: async () => { calls++; return {}; }, toast: () => {} }), false);
  assert.equal(await handleMissionClaim({ dataset: {}, disabled: false }, { claim: async () => { calls++; return {}; }, toast: () => {} }), false);
  assert.equal(await handleMissionClaim(null, { claim: async () => { calls++; return {}; }, toast: () => {} }), false);
  assert.equal(calls, 0);
});
