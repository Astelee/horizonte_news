// Testes da alternância avatar Premium ↔ foto de perfil (paridade com
// lib/widgets/app_avatar.dart — _PremiumAvatarPhotoCycle).
// Cobre as constantes de tempo, a condição de alternar, o ciclo foto↔
// avatar com timers falsos, o respeito a prefers-reduced-motion e a
// marcação no avatarHtml (auth-ui.js) + o CSS do fade.
// Rodar:  TZ=America/Fortaleza node --test tests/portal/avatar-cycle.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  AVATAR_CYCLE_AVATAR_MS, AVATAR_CYCLE_PHOTO_MS, AVATAR_CYCLE_FADE_MS,
  shouldCycleAvatar, cycleDelayFor, nextCycleShowAvatar,
  prefersReducedMotion, startAvatarPhotoCycles, stopAvatarPhotoCycles,
} from '../../public/portal/js/avatar-cycle.js';

const authUi = fs.readFileSync(new URL('../../public/portal/js/auth-ui.js', import.meta.url), 'utf8');
const commentsJs = fs.readFileSync(new URL('../../public/portal/js/comments.js', import.meta.url), 'utf8');
const portalCss = fs.readFileSync(new URL('../../public/portal/css/portal.css', import.meta.url), 'utf8');

// ── Tempos (iguais aos do app) ─────────────────────────────────────────────
test('tempos: avatar 6 s, foto 3 s, fade 600 ms (app_avatar.dart)', () => {
  assert.equal(AVATAR_CYCLE_AVATAR_MS, 6000);
  assert.equal(AVATAR_CYCLE_PHOTO_MS, 3000);
  assert.equal(AVATAR_CYCLE_FADE_MS, 600);
  assert.equal(cycleDelayFor(true), 6000);
  assert.equal(cycleDelayFor(false), 3000);
  assert.equal(nextCycleShowAvatar(true), false);
  assert.equal(nextCycleShowAvatar(false), true);
});

// ── Condição de alternar ───────────────────────────────────────────────────
test('shouldCycleAvatar: só alterna com avatar Premium equipado E foto', () => {
  assert.equal(shouldCycleAvatar({ premiumAvatarId: 'premium_nova_aurora', photoUrl: 'https://exemplo.com/foto.jpg' }), true);
  assert.equal(shouldCycleAvatar({ premiumAvatarId: 'premium_nova_aurora', photoUrl: null }), false); // sem foto: só o avatar
  assert.equal(shouldCycleAvatar({ premiumAvatarId: null, photoUrl: 'https://exemplo.com/foto.jpg' }), false); // sem avatar: só a foto
  assert.equal(shouldCycleAvatar({}), false);
  assert.equal(shouldCycleAvatar({ premiumAvatarId: 'premium_nova_aurora', photoUrl: 'foto.jpg' }), false); // foto não-https não vale
  assert.equal(shouldCycleAvatar({ premiumAvatarId: '', photoUrl: 'https://exemplo.com/foto.jpg' }), false);
});

// ── Ciclo com timers falsos ────────────────────────────────────────────────
function fakeTimers() {
  let nextId = 1;
  const pending = new Map();
  return {
    setTimeout: (fn, ms) => { const id = nextId++; pending.set(id, { fn, ms }); return id; },
    clearTimeout: (id) => pending.delete(id),
    matchMedia: () => ({ matches: false }),
    count: () => pending.size,
    delays: () => [...pending.values()].map((p) => p.ms),
    runOne: () => {
      const [id, p] = [...pending.entries()][0];
      pending.delete(id);
      p.fn();
    },
  };
}

function fakeEl() {
  const classes = new Set();
  return {
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      contains: (c) => classes.has(c),
    },
  };
}

test('ciclo: começa no avatar (6 s), mostra a foto (3 s) e volta, em loop', () => {
  const env = fakeTimers();
  const el = fakeEl();
  const root = { querySelectorAll: (sel) => (sel === '[data-avatar-cycle]' ? [el] : []) };
  try {
    startAvatarPhotoCycles(root, env);
    assert.equal(el.classList.contains('av__cycle--photo'), false); // começa no avatar
    assert.deepEqual(env.delays(), [6000]);
    env.runOne(); // 6 s → foto
    assert.equal(el.classList.contains('av__cycle--photo'), true);
    assert.deepEqual(env.delays(), [3000]);
    env.runOne(); // 3 s → avatar de volta
    assert.equal(el.classList.contains('av__cycle--photo'), false);
    assert.deepEqual(env.delays(), [6000]);
  } finally {
    stopAvatarPhotoCycles(env);
  }
});

test('stopAvatarPhotoCycles: para os timers (nada dispara depois)', () => {
  const env = fakeTimers();
  const el = fakeEl();
  const root = { querySelectorAll: () => [el] };
  startAvatarPhotoCycles(root, env);
  assert.equal(env.count(), 1);
  stopAvatarPhotoCycles(env);
  assert.equal(env.count(), 0);
});

test('re-ligar: para os timers antigos antes de armar os novos', () => {
  const env = fakeTimers();
  const el1 = fakeEl(), el2 = fakeEl();
  try {
    startAvatarPhotoCycles({ querySelectorAll: () => [el1] }, env);
    assert.equal(env.count(), 1);
    startAvatarPhotoCycles({ querySelectorAll: () => [el2] }, env);
    assert.equal(env.count(), 1); // o timer do el1 foi parado
  } finally {
    stopAvatarPhotoCycles(env);
  }
});

test('sem [data-avatar-cycle] no escopo: não agenda nada; sem root no Node: não quebra', () => {
  const env = fakeTimers();
  try {
    startAvatarPhotoCycles({ querySelectorAll: () => [] }, env);
    assert.equal(env.count(), 0);
    startAvatarPhotoCycles(undefined, env); // sem document no Node
    assert.equal(env.count(), 0);
  } finally {
    stopAvatarPhotoCycles(env);
  }
});

// ── Movimento reduzido ─────────────────────────────────────────────────────
test('prefers-reduced-motion: sem alternância automática, fica no avatar', () => {
  const env = fakeTimers();
  env.matchMedia = () => ({ matches: true });
  assert.equal(prefersReducedMotion(env), true);
  const el = fakeEl();
  try {
    startAvatarPhotoCycles({ querySelectorAll: () => [el] }, env);
    assert.equal(env.count(), 0);
    assert.equal(el.classList.contains('av__cycle--photo'), false);
  } finally {
    stopAvatarPhotoCycles(env);
  }
  const env2 = fakeTimers();
  assert.equal(prefersReducedMotion(env2), false);
});

// ── Marcação no avatarHtml + ligações + CSS ───────────────────────────────
test('avatarHtml: com Premium + foto empilha foto + camada do avatar com data-avatar-cycle', () => {
  assert.match(authUi, /const cycle = !!\(pav && photoImg\);/);
  assert.match(authUi, /av__premium-layer/);
  assert.match(authUi, /data-avatar-cycle/);
  assert.match(authUi, /av__img--cycle/);
  // Sem um dos lados, não há ciclo: o avatar sozinho ou a foto sozinha.
  assert.match(authUi, /: pav \? premiumAvatarCanvasHtml\(pav, size\)/);
  assert.match(authUi, /: photoImg \|\| `<span class="av__ini"/);
});

test('liga o ciclo junto ao loop do avatar Premium (perfil, cabeçalho, ranking, comentários)', () => {
  assert.match(authUi, /import \{ startAvatarPhotoCycles \} from '\.\/avatar-cycle\.js';/);
  assert.match(commentsJs, /import \{ startAvatarPhotoCycles \} from '\.\/avatar-cycle\.js';/);
  assert.equal((authUi.match(/startAvatarPhotoCycles\(\);/g) || []).length, 4);
  assert.equal((commentsJs.match(/startAvatarPhotoCycles\(\);/g) || []).length, 2);
  assert.match(authUi, /startPremiumAvatarAnim\(\); startAvatarPhotoCycles\(\);/); // perfil
  assert.match(commentsJs, /startPremiumAvatarAnim\(\);\n    startAvatarPhotoCycles\(\);/); // comentários
});

test('CSS: fade de 600 ms na camada do avatar; sem transição com movimento reduzido', () => {
  assert.match(portalCss, /\.av__img--cycle \.av__premium-layer\{[^}]*transition:opacity \.6s ease-in-out/);
  assert.match(portalCss, /\.av__img--cycle\.av__cycle--photo \.av__premium-layer\{opacity:0\}/);
  assert.match(portalCss, /@media \(prefers-reduced-motion: reduce\)\{\.av__img--cycle \.av__premium-layer\{transition:none\}\}/);
});

// ── Re-ligar não zera o ciclo (a tela refaz o HTML a cada atualização) ──────
test('re-ligar no meio do ciclo mantém o lado visível e o tempo restante', () => {
  let clock = 0;
  const env = fakeTimers();
  env.now = () => clock;
  const el1 = fakeEl(), el2 = fakeEl(), el3 = fakeEl();
  try {
    startAvatarPhotoCycles({ querySelectorAll: () => [el1] }, env);
    assert.deepEqual(env.delays(), [6000]); // início: avatar por 6 s
    clock = 2000; // a tela refaz o avatar 2 s depois
    startAvatarPhotoCycles({ querySelectorAll: () => [el2] }, env);
    assert.equal(el2.classList.contains('av__cycle--photo'), false);
    assert.deepEqual(env.delays(), [4000]); // faltam 4 s para a foto, não 6
    clock = 7000; // já na fase da foto (6..9 s)
    startAvatarPhotoCycles({ querySelectorAll: () => [el3] }, env);
    assert.equal(el3.classList.contains('av__cycle--photo'), true);
    assert.deepEqual(env.delays(), [2000]); // faltam 2 s para voltar ao avatar
    env.runOne();
    assert.equal(el3.classList.contains('av__cycle--photo'), false);
    assert.deepEqual(env.delays(), [6000]);
  } finally {
    stopAvatarPhotoCycles(env);
  }
});