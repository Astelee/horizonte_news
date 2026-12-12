// Testes do resgate automático de missões (missions-auto.js).
// Rodar:  node --test tests/portal/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMissionAutoClaimer, RETRY_MS } from '../../public/portal/js/missions-auto.js';

const xp = (dm) => ({ dailyMissions: { rewardsCollected: [], ...dm } });

function setup(reply = async () => ({ ok: true, credited: true, xp: 25 })) {
  const calls = [], toasts = [];
  let t = 1000;
  const run = createMissionAutoClaimer({
    claim: (m) => { calls.push(m); return reply(m); },
    toast: (msg) => toasts.push(msg),
    now: () => t,
  });
  return { run, calls, toasts, advance: (ms) => { t += ms; } };
}

test('resgata sozinho só o que está concluído e não pago', async () => {
  const s = setup();
  await s.run(xp({ articlesRead: 2, commentsPosted: 1, rewardsCollected: ['comments'] }), 'u');
  assert.deepEqual(s.calls, ['articles']);
  assert.deepEqual(s.toasts, ['Missão concluída: +25 XP!']);
});

test('snapshots seguidos não repetem a chamada; falha tenta de novo depois', async () => {
  const s = setup(async () => null);
  const d = xp({ articlesShared: 1 });
  await Promise.all([s.run(d, 'u'), s.run(d, 'u')]);
  await s.run(d, 'u');
  assert.equal(s.calls.length, 1);
  s.advance(RETRY_MS);
  await s.run(d, 'u');
  assert.equal(s.calls.length, 2);
  assert.deepEqual(s.toasts, []);
});

test('erro de rede não estoura; sem perfil não chama nada', async () => {
  const s = setup(async () => { throw new Error('rede'); });
  await s.run(xp({ minutesOnline: 1 }), 'u');
  await s.run(null, 'u');
  assert.deepEqual(s.calls, ['minutes']);
});