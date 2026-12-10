// Testes do módulo de check-in (Etapa 5 — paridade site↔app).
// Rodar:  TZ=America/Fortaleza node --test tests/portal/checkin.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CHECKIN_REWARDS, CHECKIN_CSS,
  daysInMonth, milestonesForMonth, defForStorageKey,
  isUnlocked, nextLocked, progressToNext, hasCompletedMonthData,
  isRecoverableDay, classifyDay, computeStreaks,
  monthMatrix, hasCompletedMonth, countRecoverableDays,
  drawCheckinRewardArt,
} from '../../public/portal/js/checkin.js';

// ── Catálogo (dados exatos de CheckinRewardsConfig.all) ─────────────────────
test('CHECKIN_REWARDS: as 8 recompensas com dados exatos do config do app', () => {
  assert.equal(CHECKIN_REWARDS.length, 8);
  assert.deepEqual(CHECKIN_REWARDS.map((r) => r.storageKey), [
    'checkin_faisca', 'checkin_brasa_viva', 'checkin_anel_de_fogo', 'checkin_chama_dupla',
    'checkin_coroa_ignea', 'checkin_eclipse', 'checkin_fenix_de_cinzas', 'checkin_sol_do_horizonte',
  ]);
  assert.deepEqual(CHECKIN_REWARDS.map((r) => r.name), [
    'Faísca', 'Brasa Viva', 'Anel de Fogo', 'Chama Dupla',
    'Coroa Ígnea', 'Eclipse', 'Fênix de Cinzas', 'Sol do Horizonte',
  ]);
  assert.deepEqual(CHECKIN_REWARDS.map((r) => r.requiredStreak), [3, 5, 7, 10, 14, 18, 24, 31]);
  assert.deepEqual(CHECKIN_REWARDS.map((r) => r.bonusXp), [15, 25, 40, 60, 90, 130, 200, 350]);
  assert.deepEqual(CHECKIN_REWARDS.map((r) => r.kind), [
    'emblema', 'simbolo', 'moldura', 'efeito', 'icone', 'moldura', 'icone', 'icone',
  ]);
  assert.deepEqual(CHECKIN_REWARDS.map((r) => r.rarity), [1, 2, 3, 3, 4, 4, 5, 5]);
  assert.deepEqual(CHECKIN_REWARDS[0].gradient, ['#FF8C3A', '#FFD54F']);
  assert.deepEqual(CHECKIN_REWARDS[1].gradient, ['#FF6B00', '#CC2200']);
  assert.deepEqual(CHECKIN_REWARDS[2].gradient, ['#FF6D00', '#FFAB40']);
  assert.deepEqual(CHECKIN_REWARDS[3].gradient, ['#FF3D00', '#FFFFFF']);
  assert.deepEqual(CHECKIN_REWARDS[4].gradient, ['#FFD54F', '#FF6B00']);
  assert.deepEqual(CHECKIN_REWARDS[5].gradient, ['#1A0A00', '#FF6B00']);
  assert.deepEqual(CHECKIN_REWARDS[6].gradient, ['#FF3D00', '#FFC400']);
  assert.deepEqual(CHECKIN_REWARDS[7].gradient, ['#FFFFFF', '#FFB300', '#FF6B00']);
  assert.deepEqual(CHECKIN_REWARDS.map((r) => r.accentColor), [
    '#FF8C3A', '#FF6B00', '#FF9100', '#FF5722', '#FFC107', '#FF7A1A', '#FF5722', '#FFD54F',
  ]);
  assert.equal(CHECKIN_REWARDS[0].description, 'Uma chama pequena com fagulhas. O começo do hábito.');
  assert.equal(CHECKIN_REWARDS[7].description, 'O mês inteiro, sem falhar um dia. O item mais raro do Horizonte News.');
  assert.equal(defForStorageKey('checkin_faisca').id, 'faisca');
  assert.equal(defForStorageKey('checkin_sol_do_horizonte').id, 'solDoHorizonte');
  assert.equal(defForStorageKey('inexistente'), null);
});

// ── Calendário real ─────────────────────────────────────────────────────────
test('daysInMonth: 28/29/30/31 conforme o calendário real', () => {
  assert.equal(daysInMonth(2026, 2), 28); // 2026 não é bissexto
  assert.equal(daysInMonth(2024, 2), 29); // bissexto
  assert.equal(daysInMonth(2026, 1), 31);
  assert.equal(daysInMonth(2026, 4), 30);
  assert.equal(daysInMonth(2026, 12), 31);
});

test('milestonesForMonth: último marco é o último dia real do mês', () => {
  assert.deepEqual(milestonesForMonth(2026, 2).map((r) => r.requiredStreak), [3, 5, 7, 10, 14, 18, 24, 28]);
  assert.deepEqual(milestonesForMonth(2024, 2).map((r) => r.requiredStreak), [3, 5, 7, 10, 14, 18, 24, 29]);
  assert.deepEqual(milestonesForMonth(2026, 1).map((r) => r.requiredStreak), [3, 5, 7, 10, 14, 18, 24, 31]);
  assert.deepEqual(milestonesForMonth(2026, 4).map((r) => r.requiredStreak), [3, 5, 7, 10, 14, 18, 24, 30]);
  // O catálogo original não é mutado pelo ajuste do mês.
  assert.equal(CHECKIN_REWARDS[7].requiredStreak, 31);
  assert.equal(defForStorageKey('checkin_sol_do_horizonte', 2026, 2).requiredStreak, 28);
});

// ── Desbloqueio / próximo marco / progresso ────────────────────────────────
test('isUnlocked: marcos fixos pelo recorde; Sol do Horizonte só com mês completo ou recorde >= 31', () => {
  const [faisca, , anel, , , , , sol] = CHECKIN_REWARDS;
  assert.equal(isUnlocked(faisca, 2), false);
  assert.equal(isUnlocked(faisca, 3), true);
  assert.equal(isUnlocked(anel, 6), false);
  assert.equal(isUnlocked(anel, 7), true);
  assert.equal(isUnlocked(sol, 28, false), false);
  assert.equal(isUnlocked(sol, 28, true), true); // mês completo (fevereiro, 28 dias)
  assert.equal(isUnlocked(sol, 30, true), true);
  assert.equal(isUnlocked(sol, 31, false), true); // compatibilidade com perfis antigos
  assert.equal(isUnlocked(null, 99), false);
});

test('nextLocked: primeiro marco ainda bloqueado, ou null com a coleção completa', () => {
  assert.equal(nextLocked(0, false, 2026, 2).storageKey, 'checkin_faisca');
  assert.equal(nextLocked(3, false, 2026, 2).storageKey, 'checkin_brasa_viva');
  assert.equal(nextLocked(5, false, 2026, 2).storageKey, 'checkin_anel_de_fogo');
  assert.equal(nextLocked(24, false, 2026, 2).storageKey, 'checkin_sol_do_horizonte');
  assert.equal(nextLocked(24, true, 2026, 2), null);
  assert.equal(nextLocked(31, false, 2026, 1), null);
});

test('progressToNext: fração entre o marco anterior e o próximo', () => {
  assert.equal(progressToNext(0, 0, false, 2026, 2), 0);
  assert.equal(progressToNext(3, 3, false, 2026, 2), 0); // marco 3 atingido, próximo é 5
  assert.equal(progressToNext(4, 4, false, 2026, 2), 0.5); // metade de 3 → 5
  assert.equal(progressToNext(5, 5, false, 2026, 2), 0); // marco 5 atingido, próximo é 7
  assert.equal(progressToNext(6, 6, false, 2026, 2), 0.5);
  assert.equal(progressToNext(31, 31, false, 2026, 1), 1); // coleção completa
  assert.equal(progressToNext(28, 28, true, 2026, 2), 1);
});

test('hasCompletedMonthData: conquista, emblema equipado ou recorde >= 31', () => {
  assert.equal(hasCompletedMonthData({ achievements: ['checkin_month_complete'] }), true);
  assert.equal(hasCompletedMonthData({ equippedCheckinRewardId: 'checkin_sol_do_horizonte' }), true);
  assert.equal(hasCompletedMonthData({ longestCheckinStreak: 31 }), true);
  assert.equal(hasCompletedMonthData({ longestCheckinStreak: 30 }), false);
  assert.equal(hasCompletedMonthData({}), false);
  assert.equal(hasCompletedMonthData(null), false);
});

// ── Dia recuperável ─────────────────────────────────────────────────────────
test('isRecoverableDay: ontem sim, hoje não, mês passado não', () => {
  assert.equal(isRecoverableDay('2026-12-09', '2026-12-10'), true);
  assert.equal(isRecoverableDay('2026-12-01', '2026-12-10'), true);
  assert.equal(isRecoverableDay('2026-12-10', '2026-12-10'), false); // hoje
  assert.equal(isRecoverableDay('2026-12-11', '2026-12-10'), false); // futuro
  assert.equal(isRecoverableDay('2026-11-30', '2026-12-10'), false); // mês passado
  assert.equal(isRecoverableDay('2025-12-09', '2026-12-10'), false); // ano passado
  assert.equal(isRecoverableDay('invalida', '2026-12-10'), false);
});

// ── Classificação dos dias ──────────────────────────────────────────────────
test('classifyDay: todos os estados', () => {
  const statuses = { '2026-12-08': 'done', '2026-12-09': 'recovered' };
  const today = '2026-12-10';
  assert.equal(classifyDay('2026-12-08', statuses, today), 'done');
  assert.equal(classifyDay('2026-12-09', statuses, today), 'recovered');
  assert.equal(classifyDay('2026-12-10', statuses, today), 'today');
  assert.equal(classifyDay('2026-12-07', statuses, today), 'missed');
  assert.equal(classifyDay('2026-12-11', statuses, today), 'future');
  assert.equal(classifyDay('2026-12-31', statuses, today), 'future');
  // Dia registrado sempre aparece — mesmo em mês anterior.
  assert.equal(classifyDay('2026-11-30', { '2026-11-30': 'done' }, today), 'done');
  // Mês anterior sem registro: fora da janela (beforeStart).
  assert.equal(classifyDay('2026-11-29', statuses, today), 'beforeStart');
  // Antes do primeiro check-in: beforeStart (regra da tarefa).
  assert.equal(classifyDay('2026-12-03', statuses, today, '2026-12-05'), 'beforeStart');
  assert.equal(classifyDay('2026-12-05', statuses, today, '2026-12-05'), 'missed');
  assert.equal(classifyDay('2026-12-06', statuses, today, '2026-12-05'), 'missed');
});

// ── Sequência ───────────────────────────────────────────────────────────────
test('computeStreaks: sequência simples terminando hoje', () => {
  const r = computeStreaks({
    '2026-12-08': 'done', '2026-12-09': 'done', '2026-12-10': 'done',
  }, '2026-12-10');
  assert.deepEqual(r, {
    current: 3, longest: 3, lastDate: '2026-12-10', firstDate: '2026-12-08',
    totalDays: 3, recoveredDays: 0,
  });
});

test('computeStreaks: buraco quebra a sequência atual, mas o recorde fica', () => {
  const r = computeStreaks({
    '2026-12-01': 'done', '2026-12-02': 'done', '2026-12-03': 'done',
    '2026-12-05': 'done', '2026-12-06': 'done',
  }, '2026-12-06');
  assert.equal(r.current, 2);
  assert.equal(r.longest, 3);
  assert.equal(r.totalDays, 5);
});

test('computeStreaks: recovered conta igual a done', () => {
  const r = computeStreaks({
    '2026-12-08': 'done', '2026-12-09': 'recovered', '2026-12-10': 'done',
  }, '2026-12-10');
  assert.equal(r.current, 3);
  assert.equal(r.longest, 3);
  assert.equal(r.recoveredDays, 1);
});

test('computeStreaks: virada de mês zera a sequência atual, mas não o recorde', () => {
  // Último check-in 31/01, hoje 01/02: sequência atual zerada.
  const r = computeStreaks({
    '2026-01-30': 'done', '2026-01-31': 'done',
  }, '2026-02-01');
  assert.equal(r.current, 0);
  assert.equal(r.longest, 2);
  // Dia 1 nunca emenda com o dia 31 do mês anterior.
  const r2 = computeStreaks({
    '2026-01-31': 'done', '2026-02-01': 'done',
  }, '2026-02-01');
  assert.equal(r2.current, 1);
  assert.equal(r2.longest, 1);
});

test('computeStreaks: sequência de ontem ainda vale hoje (hoje sem check-in)', () => {
  const r = computeStreaks({ '2026-12-08': 'done', '2026-12-09': 'done' }, '2026-12-10');
  assert.equal(r.current, 2);
  assert.equal(r.longest, 2);
  // Último dia coberto antes de ontem: sequência quebrada.
  const r2 = computeStreaks({ '2026-12-08': 'done' }, '2026-12-10');
  assert.equal(r2.current, 0);
  assert.equal(r2.longest, 1);
});

test('computeStreaks: sem histórico', () => {
  assert.deepEqual(computeStreaks({}, '2026-12-10'), {
    current: 0, longest: 0, lastDate: null, firstDate: null, totalDays: 0, recoveredDays: 0,
  });
  assert.deepEqual(computeStreaks({ invalida: 'done' }, '2026-12-10'), {
    current: 0, longest: 0, lastDate: null, firstDate: null, totalDays: 0, recoveredDays: 0,
  });
});

// ── Matriz do mês / mês completo ────────────────────────────────────────────
test('monthMatrix: semanas de domingo a sábado, com casas vazias', () => {
  // Janeiro de 2026 começa numa quinta-feira.
  const jan = monthMatrix(2026, 1);
  assert.deepEqual(jan[0], [null, null, null, null, 1, 2, 3]);
  assert.equal(jan.length, 5);
  assert.equal(jan.flat().filter((d) => d != null).length, 31);
  // Fevereiro de 2026 começa num domingo: sem casas vazias na 1ª semana.
  const fev = monthMatrix(2026, 2);
  assert.deepEqual(fev[0], [1, 2, 3, 4, 5, 6, 7]);
  assert.equal(fev.length, 4);
  assert.equal(fev.flat().filter((d) => d != null).length, 28);
  // Toda semana tem 7 colunas.
  for (const weeks of [jan, fev, monthMatrix(2026, 4)]) {
    for (const w of weeks) assert.equal(w.length, 7);
  }
});

test('hasCompletedMonth: todos os dias com done/recovered', () => {
  const full = {};
  for (let d = 1; d <= 28; d++) full[`2026-02-${String(d).padStart(2, '0')}`] = d % 2 ? 'done' : 'recovered';
  assert.equal(hasCompletedMonth(full, 2026, 2), true);
  const missing = { ...full };
  delete missing['2026-02-15'];
  assert.equal(hasCompletedMonth(missing, 2026, 2), false);
  assert.equal(hasCompletedMonth({}, 2026, 2), false);
  // Fevereiro completo não completa janeiro (31 dias).
  assert.equal(hasCompletedMonth(full, 2026, 1), false);
});

test('countRecoverableDays: só os dias perdidos do mês atual, antes de hoje', () => {
  const statuses = { '2026-12-08': 'done', '2026-12-09': 'recovered' };
  // Dias 1..9 sem registro, hoje é dia 10 → 7 perdidos.
  assert.equal(countRecoverableDays(statuses, '2026-12-10'), 7);
  assert.equal(countRecoverableDays(statuses, '2026-12-10', '2026-12-05'), 3); // 5, 6 e 7 (8 e 9 feitos)
  assert.equal(countRecoverableDays({}, '2026-12-01'), 0); // dia 1: nada perdido ainda
});

// ── Arte ────────────────────────────────────────────────────────────────────
test('drawCheckinRewardArt: desenha sem estourar com um contexto 2d falso', () => {
  const gradient = { addColorStop() {} };
  const ctx = {
    clearRect() {}, createRadialGradient: () => gradient, createLinearGradient: () => gradient,
    beginPath() {}, arc() {}, fill() {}, stroke() {}, ellipse() {}, moveTo() {},
    bezierCurveTo() {}, fillStyle: '', strokeStyle: '', lineWidth: 1,
  };
  const canvas = { width: 96, height: 96, getContext: () => ctx };
  assert.equal(drawCheckinRewardArt(canvas, CHECKIN_REWARDS[0]), true);
  assert.equal(drawCheckinRewardArt(canvas, CHECKIN_REWARDS[7], { locked: true }), true);
  assert.equal(drawCheckinRewardArt(canvas, null), true); // def inválido usa fallback
  assert.equal(drawCheckinRewardArt(null, CHECKIN_REWARDS[0]), false);
  assert.equal(drawCheckinRewardArt({ getContext: () => null }, CHECKIN_REWARDS[0]), false);
});

// ── Guarda de CSS ───────────────────────────────────────────────────────────
test('CHECKIN_CSS: contém os seletores principais da página', () => {
  for (const sel of [
    '.checkin-hero', '.checkin-hero__num', '.checkin-banner', '.checkin-btn',
    '.checkin-progress', '.checkin-progress__bar', '.checkin-calendar',
    '.checkin-cal__day', '.checkin-cal__day--done', '.checkin-cal__day--missed',
    '.checkin-cal__day--today', '.checkin-cal__day--future',
    '.checkin-vault', '.checkin-vault__tile', '.checkin-vault__tile--locked',
    '.checkin-modal', '.checkin-sheet',
  ]) {
    assert.ok(CHECKIN_CSS.includes(sel), `CSS deve conter ${sel}`);
  }
});
