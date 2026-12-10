// Testes do cliente de XP do portal.
// Rodar:  node --test "tests/portal/*.test.mjs"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { todayLocalDate, awardOnline, claimMissionReward } from '../../public/portal/js/xp.js';

test('data local yyyy-MM-dd (mês e dia com zero à esquerda)', () => {
  assert.equal(todayLocalDate(new Date(2026, 0, 5)), '2026-01-05');   // 05/01/2026
  assert.equal(todayLocalDate(new Date(2026, 11, 9)), '2026-12-09');  // 09/12/2026
  assert.equal(todayLocalDate(new Date(2026, 9, 31)), '2026-10-31');  // 31/10/2026
  assert.equal(todayLocalDate(new Date(2027, 0, 1)), '2027-01-01');   // virada de ano
  assert.equal(todayLocalDate(new Date(2024, 1, 29)), '2024-02-29');  // ano bissexto
});

test('data local usa o fuso do aparelho, não UTC', () => {
  // 09/12/2026 às 23h no fuso local (-03) já é 10/12 em UTC.
  const d = new Date(2026, 11, 9, 23, 0, 0);
  assert.equal(todayLocalDate(d), '2026-12-09');
  assert.equal(d.toISOString().slice(0, 10), '2026-12-10');
});

test('awardOnline e claimMissionReward sem sessão devolvem null sem tocar na rede', async () => {
  // Sem localStorage no Node, hasSessionHint() é false: postXp nem chama fetch.
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('fetch não deveria ser chamado'); };
  try {
    assert.equal(await awardOnline(), null);
    assert.equal(await claimMissionReward('articles'), null);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('claimMissionReward sem missão devolve null', async () => {
  assert.equal(await claimMissionReward(), null);
  assert.equal(await claimMissionReward(''), null);
});
