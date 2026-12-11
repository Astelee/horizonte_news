// Testes do módulo de check-in (Etapa 5 — paridade site↔app).
// Rodar:  TZ=America/Fortaleza node --test tests/portal/checkin.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  CHECKIN_REWARDS, CHECKIN_CSS,
  daysInMonth, milestonesForMonth, defForStorageKey,
  isUnlocked, nextLocked, progressToNext, hasCompletedMonthData,
  isRecoverableDay, classifyDay, computeStreaks,
  monthMatrix, hasCompletedMonth, countRecoverableDays,
  drawCheckinRewardArt, paintCheckinRewardCanvases,
  startCheckinRewardAnim, stopCheckinRewardAnim, CHK_ANIM_MS,
} from '../../public/portal/js/checkin.js';
import { paintCheckinReward, CHECKIN_PAINTERS } from '../../public/portal/js/checkin-art.js';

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
    bezierCurveTo() {}, quadraticCurveTo() {}, lineTo() {}, closePath() {},
    save() {}, restore() {}, translate() {}, scale() {}, rotate() {}, clip() {},
    fillRect() {}, fillStyle: '', strokeStyle: '', lineWidth: 1,
    lineCap: '', lineJoin: '', globalAlpha: 1,
    setTransform() {}, transform() {}, rect() {}, roundRect() {}, createConicGradient: () => gradient,
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
  };
  const canvas = { width: 96, height: 96, getContext: () => ctx };
  assert.equal(drawCheckinRewardArt(canvas, CHECKIN_REWARDS[0]), true);
  assert.equal(drawCheckinRewardArt(canvas, CHECKIN_REWARDS[7], { locked: true }), true);
  assert.equal(drawCheckinRewardArt(canvas, null), true); // def inválido usa fallback
  assert.equal(drawCheckinRewardArt(null, CHECKIN_REWARDS[0]), false);
  assert.equal(drawCheckinRewardArt({ getContext: () => null }, CHECKIN_REWARDS[0]), false);
});

// ── Arte: 8 motivos distintos (o bug do Diego: os 8 eram a mesma bolinha) ───
// Antes, drawCheckinRewardArt desenhava o mesmo orbe + chama para as 8
// recompensas. Estes testes provam que cada emblema agora tem um desenho
// próprio (assinatura visual distinta) e anima de verdade, no molde dos
// testes de movimento visível dos avatares Premium (PR #28).
test('CHECKIN_REWARDS: cada recompensa tem um motivo próprio', () => {
  const motifs = CHECKIN_REWARDS.map((r) => r.motif);
  assert.deepEqual(motifs, [
    'faisca', 'brasaViva', 'anelDeFogo', 'chamaDupla',
    'coroaIgnea', 'eclipse', 'fenixDeCinzas', 'solDoHorizonte',
  ]);
  assert.equal(new Set(motifs).size, 8);
});

function geometryCtx() {
  const mul = (m, n) => [
    m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
  ];
  const apply = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  let ctm = [1, 0, 0, 1, 0, 0];
  const stack = [];
  let points = [];
  const grad = { addColorStop() {} };
  const g = {
    get points() { return points; },
    save() { stack.push(ctm.slice()); },
    restore() { ctm = stack.pop() || [1, 0, 0, 1, 0, 0]; },
    translate(x, y) { ctm = mul(ctm, [1, 0, 0, 1, x, y]); },
    scale(x, y) { ctm = mul(ctm, [x, 0, 0, y, 0, 0]); },
    rotate(a) { const c = Math.cos(a), s = Math.sin(a); ctm = mul(ctm, [c, s, -s, c, 0, 0]); },
    beginPath() {}, closePath() {}, fill() {}, stroke() {}, clip() {},
    setTransform() {}, transform() {},
    getTransform() { return { a: ctm[0], b: ctm[1], c: ctm[2], d: ctm[3], e: ctm[4], f: ctm[5] }; },
    rect(x, y, w, h) { points.push(apply(ctm, x, y), apply(ctm, x + w, y + h)); },
    roundRect(x, y, w, h) { points.push(apply(ctm, x, y), apply(ctm, x + w, y + h)); },
    createConicGradient: () => grad,
    clearRect() { points = []; },
    moveTo(x, y) { points.push(apply(ctm, x, y)); },
    lineTo(x, y) { points.push(apply(ctm, x, y)); },
    quadraticCurveTo(cx, cy, x, y) { points.push(apply(ctm, cx, cy), apply(ctm, x, y)); },
    bezierCurveTo(c1x, c1y, c2x, c2y, x, y) { points.push(apply(ctm, c1x, c1y), apply(ctm, c2x, c2y), apply(ctm, x, y)); },
    arc(x, y, r) { const [px, py] = apply(ctm, x, y); points.push([px, py], [px + r * Math.abs(ctm[0]), py], [px, py + r * Math.abs(ctm[3])]); },
    ellipse(x, y, rx, ry) { const [px, py] = apply(ctm, x, y); points.push([px, py], [px + rx * Math.abs(ctm[0]), py], [px, py + ry * Math.abs(ctm[3])]); },
    fillRect(x, y, w, h) { points.push(apply(ctm, x, y), apply(ctm, x + w, y + h)); },
    strokeRect(x, y, w, h) { points.push(apply(ctm, x, y), apply(ctm, x + w, y + h)); },
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
  };
  return g;
}
// Quadro do emblema em px (canvas 96), dado o relógio em segundos: o app usa
// t = segundos / 6 sem wrap (Ticker cru).
const motifFrame = (def, seconds) => {
  const g = geometryCtx();
  paintCheckinReward(g, def.id, 96, (seconds * 1000) / CHK_ANIM_MS, def.accentColor);
  return g.points;
};
const maxPointDisp = (a, b) => {
  let m = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    m = Math.max(m, Math.hypot(a[i][0] - b[i][0], a[i][1] - b[i][1]));
  }
  return m;
};
// Assinatura visual: o conjunto de pontos do desenho, quantizado —
// dois motivos diferentes não podem ter a mesma assinatura.
const signature = (points) => [...new Set(points.map(([x, y]) => `${Math.round(x * 2) / 2},${Math.round(y * 2) / 2}`))].sort().join('|');

test('paintCheckinReward: os 8 motivos têm assinatura visual distinta', () => {
  const sigs = new Map();
  for (const def of CHECKIN_REWARDS) {
    const pts = motifFrame(def, 0.12);
    assert.ok(pts.length > 10, `${def.id}: motivo não desenha nada`);
    sigs.set(def.id, signature(pts));
  }
  assert.equal(new Set(sigs.values()).size, 8, 'dois emblemas com a mesma assinatura — o bug do Diego voltou');
});

test('paintCheckinReward: quadro 0 ≠ quadro 0.5 para os 8 motivos', () => {
  for (const def of CHECKIN_REWARDS) {
    assert.notDeepEqual(motifFrame(def, 0.5), motifFrame(def, 0), `${def.id}: motivo não usa o tempo (travado)`);
  }
});

test('movimento visível: todo emblema desloca ≥ 0,3 px em 0,5 s de relógio', () => {
  for (const def of CHECKIN_REWARDS) {
    const d = maxPointDisp(motifFrame(def, 0), motifFrame(def, 0.5));
    assert.ok(d >= 0.3, `${def.id}: só ${d.toFixed(2)} px em 0,5 s — imperceptível`);
  }
});

test('checkin-art: um painter por emblema, com os mesmos ids do enum do app', () => {
  assert.deepEqual(Object.keys(CHECKIN_PAINTERS), CHECKIN_REWARDS.map((r) => r.id));
});

test('drawCheckinRewardArt bloqueado: quadro congelado (tempo não muda o desenho)', () => {
  const g = geometryCtx();
  const canvas = { width: 96, height: 96, getContext: () => g };
  drawCheckinRewardArt(canvas, CHECKIN_REWARDS[4], { locked: true, time: 0 });
  const first = g.points.map((p) => [...p]);
  drawCheckinRewardArt(canvas, CHECKIN_REWARDS[4], { locked: true, time: 3 });
  assert.deepEqual(g.points, first, 'bloqueado não pode animar');
});

test('paintCheckinRewardCanvases: pinta os canvas marcados e ignora chave desconhecida', () => {
  const mk = (key, locked) => {
    const g = geometryCtx();
    const cv = {
      width: 42, height: 42, style: {},
      getAttribute: (n) => (n === 'data-checkin-art' ? key : n === 'data-checkin-locked' ? locked : null),
      getContext: () => g, __g: g,
    };
    return cv;
  };
  const cvA = mk('checkin_faisca', '0');
  const cvB = mk('checkin_sol_do_horizonte', '1');
  const cvBad = mk('checkin_inexistente', '0');
  const root = { querySelectorAll: (sel) => (sel === 'canvas[data-checkin-art]' ? [cvA, cvB, cvBad] : []) };
  assert.doesNotThrow(() => paintCheckinRewardCanvases(root));
  assert.ok(cvA.__g.points.length > 10, 'Faísca desenhada');
  assert.ok(cvB.__g.points.length > 10, 'Sol bloqueado desenhado (congelado)');
  assert.equal(cvBad.__g.points.length, 0, 'chave desconhecida não desenha nada');
});

function stubRaf() {
  const saved = { raf: globalThis.requestAnimationFrame, caf: globalThis.cancelAnimationFrame };
  const queue = [];
  const cancelled = [];
  let seq = 0;
  globalThis.requestAnimationFrame = (cb) => { const id = ++seq; queue.push({ id, cb }); return id; };
  globalThis.cancelAnimationFrame = (id) => {
    cancelled.push(id);
    const i = queue.findIndex((x) => x.id === id);
    if (i >= 0) queue.splice(i, 1);
  };
  return { queue, cancelled, restore: () => { globalThis.requestAnimationFrame = saved.raf; globalThis.cancelAnimationFrame = saved.caf; } };
}

test('startCheckinRewardAnim: agenda rAF e anima os 8 emblemas; stop cancela', () => {
  const { queue, cancelled, restore } = stubRaf();
  try {
    const canvases = CHECKIN_REWARDS.map((def) => {
      const g = geometryCtx();
      return {
        width: 96, height: 96, style: {},
        getAttribute: (n) => (n === 'data-checkin-art' ? def.storageKey : n === 'data-checkin-locked' ? '0' : null),
        getContext: () => g, __g: g,
      };
    });
    const root = { querySelectorAll: (sel) => (sel === 'canvas[data-checkin-art]' ? canvases : []) };
    startCheckinRewardAnim(root);
    assert.equal(queue.length, 1, 'loop agendado');
    queue.shift().cb(1000);
    const before = canvases.map((cv) => cv.__g.points.map((p) => [...p]));
    queue.shift().cb(1700); // +0,7 s: slow +0,12, fast +0,44
    assert.equal(queue.length, 1, 'loop reagendado');
    for (let i = 0; i < canvases.length; i++) {
      const d = maxPointDisp(before[i], canvases[i].__g.points);
      assert.ok(d >= 2, `${CHECKIN_REWARDS[i].id}: loop só ${d.toFixed(2)} px em 0,7 s`);
    }
    stopCheckinRewardAnim();
    assert.ok(cancelled.length >= 1, 'cancelAnimationFrame chamado');
    assert.equal(queue.length, 0);
  } finally {
    restore();
    stopCheckinRewardAnim();
  }
});

test('startCheckinRewardAnim: com prefers-reduced-motion, quadro estático e sem loop', () => {
  const { queue, restore } = stubRaf();
  const savedMm = globalThis.matchMedia;
  globalThis.matchMedia = () => ({ matches: true });
  try {
    const g = geometryCtx();
    const cv = {
      width: 96, height: 96, style: {},
      getAttribute: (n) => (n === 'data-checkin-art' ? 'checkin_faisca' : null),
      getContext: () => g,
    };
    const root = { querySelectorAll: () => [cv] };
    startCheckinRewardAnim(root);
    assert.ok(g.points.length > 10, 'quadro estático desenhado');
    assert.equal(queue.length, 0, 'nenhum rAF com movimento reduzido');
  } finally {
    globalThis.matchMedia = savedMm;
    restore();
    stopCheckinRewardAnim();
  }
});

test('startCheckinRewardAnim: canvas bloqueado não entra no loop', () => {
  const { queue, restore } = stubRaf();
  try {
    const g = geometryCtx();
    const cv = {
      width: 96, height: 96, style: {},
      getAttribute: (n) => (n === 'data-checkin-art' ? 'checkin_faisca' : n === 'data-checkin-locked' ? '1' : null),
      getContext: () => g,
    };
    const root = { querySelectorAll: () => [cv] };
    startCheckinRewardAnim(root);
    assert.equal(queue.length, 0, 'sem canvas animável, sem loop');
    assert.ok(g.points.length === 0, 'bloqueado não é desenhado pelo loop (fica no quadro da pintura)');
  } finally {
    restore();
    stopCheckinRewardAnim();
  }
});

test('check-in liga o loop na montagem e para no cleanup (guarda de fonte)', () => {
  const src = fs.readFileSync(new URL('../../public/portal/js/checkin.js', import.meta.url), 'utf8');
  assert.ok(src.includes('paintCheckinRewardCanvases(root);'), 'paintArts usa o pintor do cofre');
  assert.ok(src.includes('startCheckinRewardAnim(root);'), 'paintArts liga o loop');
  assert.ok(src.includes('stopCheckinRewardAnim();'), 'cleanup para o loop');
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

// ── Selo flutuante ao lado do avatar (app_avatar.dart) ──────────────────────
import { checkinAvatarBadgeHtml, checkinBadgeSize, CHECKIN_EMBLEMS } from '../../public/portal/js/checkin-art.js';
test('emblema equipado: flutua no canto inferior direito, tamanho 42 % do avatar (14–28 px)', () => {
  assert.equal(checkinBadgeSize(20), 14);
  assert.equal(checkinBadgeSize(84), 28);
  assert.equal(checkinBadgeSize(40), 16.8);
  const html = checkinAvatarBadgeHtml('checkin_faisca', 84, 120);
  assert.match(html, /class="av__checkin"/);
  assert.match(html, /data-av-checkin="checkin_faisca"/);
  // right/bottom = (total − size)/2 − 12 % do selo = 18 − 3,36
  assert.match(html, /right:14\.64px;bottom:14\.64px/);
  assert.equal(checkinAvatarBadgeHtml('checkin_inexistente', 84, 120), '');
  assert.equal(checkinAvatarBadgeHtml(null, 84, 120), '');
});
test('CHECKIN_EMBLEMS: mesma chave, id e cor do catálogo do check-in', () => {
  for (const r of CHECKIN_REWARDS) {
    assert.equal(CHECKIN_EMBLEMS[r.storageKey]?.id, r.id);
    assert.equal(CHECKIN_EMBLEMS[r.storageKey]?.accent, r.accentColor);
  }
});