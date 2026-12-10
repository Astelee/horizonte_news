// Testes da animação de level-up do portal (item 4 — paridade site↔app).
// Rodar:  TZ=America/Fortaleza node --test tests/portal/level-up.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  LEVEL_UP_TIMES, LEVEL_UP_PARTICLE_COUNT, LEVEL_UP_CONFETTI_COUNT,
  createLevelUpTracker, makeLevelUpParticles, makeLevelUpConfetti,
  levelUpPanelHtml, showLevelUpOverlay,
} from '../../public/portal/js/level-up.js';

test('createLevelUpTracker: ignora o primeiro snapshot, dispara só na subida', () => {
  const t = createLevelUpTracker();
  assert.equal(t.check(5), false); // calibra
  assert.equal(t.check(5), false); // mesmo nível
  assert.equal(t.check(4), false); // queda não dispara
  assert.equal(t.check(6), true); // subida
  assert.equal(t.check(6), false);
  assert.equal(t.check(7), true);
});

test('createLevelUpTracker: sem snapshot inicial, o primeiro check calibra', () => {
  const t = createLevelUpTracker();
  assert.equal(t.check(1), false);
  assert.equal(t.check(2), true);
});

test('makeLevelUpParticles: 100 partículas, paleta do nível, determinístico', () => {
  const a = makeLevelUpParticles(10);
  const b = makeLevelUpParticles(10);
  assert.equal(a.length, LEVEL_UP_PARTICLE_COUNT);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, makeLevelUpParticles(11));
  for (const p of a) {
    assert.ok(p.angle >= 0 && p.angle < Math.PI * 2);
    assert.ok(p.speed >= 70 && p.speed <= 330);
    assert.ok(p.size >= 2 && p.size <= 7.5);
    assert.ok(p.fadeStart >= 0.3 && p.fadeStart <= 0.6);
  }
  // Paleta: branco + cor do nível 10 (#FFD700) + gradiente
  const colors = new Set(a.map((p) => p.color));
  assert.ok(colors.has('#FFFFFF'));
  assert.ok(colors.has('#FFD700'));
});

test('makeLevelUpConfetti: 110 peças, cores do app, determinístico', () => {
  const a = makeLevelUpConfetti(5);
  const b = makeLevelUpConfetti(5);
  assert.equal(a.length, LEVEL_UP_CONFETTI_COUNT);
  assert.deepEqual(a, b);
  for (const c of a) {
    assert.ok(c.x >= 0 && c.x < 1);
    assert.ok(c.delay >= 0 && c.delay <= 0.5);
    assert.ok(c.speed >= 0.3 && c.speed <= 1);
    assert.ok(c.size >= 4 && c.size <= 12);
    assert.ok(typeof c.isRect === 'boolean');
  }
  const colors = new Set(a.map((c) => c.color));
  assert.ok(colors.has('#FFD700'));
  assert.ok(colors.has('#FFFFFF'));
});

test('levelUpPanelHtml: estrutura do app (LEVEL UP!, número, título, desbloqueio, moldura)', () => {
  const html = levelUpPanelHtml(10);
  assert.match(html, /LEVEL UP!/);
  assert.match(html, /data-from="9" data-to="10"/);
  assert.match(html, /FÃ DA INFORMAÇÃO/);
  assert.match(html, /Desbloqueado: .*Glow intenso/);
  assert.match(html, /Moldura Especial/);
  assert.match(html, /--lvl-c:#FFD700/);
  // Nível máximo: o desbloqueio é o título final (nextLevelUnlock(29)).
  assert.match(levelUpPanelHtml(30), /Desbloqueado: Título máximo de Horizonte Elite/);
  assert.match(levelUpPanelHtml(30), /Moldura Horizonte Elite/);
});

test('LEVEL_UP_TIMES: sequência do app (painel 200ms, entrada 700ms, saída ~3,7s)', () => {
  assert.equal(LEVEL_UP_TIMES.panelDelayMs, 200);
  assert.equal(LEVEL_UP_TIMES.entryMs, 700);
  assert.equal(LEVEL_UP_TIMES.particleMs, 1200);
  assert.equal(LEVEL_UP_TIMES.confettiMs, 3000);
  assert.equal(LEVEL_UP_TIMES.auraMs, 1500);
  assert.equal(LEVEL_UP_TIMES.autoCloseMs, 3700);
  assert.equal(LEVEL_UP_TIMES.exitMs, 500);
});

// DOM mínimo para o overlay (sem canvas real: movimento reduzido via
// ausência de rAF → só o painel, com auto-fechamento por timer falso).
function fakeDoc() {
  const els = [];
  const head = { appendChild: (el) => els.push(el) };
  const body = { appendChild: (el) => els.push(el) };
  const mkEl = (tag) => {
    const el = {
      tag, className: '', textContent: '', innerHTML: '', style: {},
      children: [], parentNode: null,
      classList: { add: (c) => { el._cls = el._cls || new Set(); el._cls.add(c); }, contains: (c) => !!el._cls?.has(c) },
      attrs: {},
      setAttribute: (k, v) => { el.attrs[k] = v; },
      getAttribute: (k) => el.attrs[k],
      appendChild: (c) => { el.children.push(c); c.parentNode = el; return c; },
      addEventListener: () => {},
      querySelector: (sel) => (sel === '.lvlup__num' ? { textContent: '' } : null),
      remove: () => { el._removed = true; },
    };
    return el;
  };
  return {
    els, head, body,
    createElement: (tag) => mkEl(tag),
    getElementById: () => null,
    querySelector: () => null,
  };
}

test('showLevelUpOverlay: monta o painel e agenda o fechamento automático (~3,7s)', () => {
  const doc = fakeDoc();
  const scheduled = [];
  const env = {
    document: doc,
    setTimeout: (fn, ms) => { scheduled.push(ms); return scheduled.length; },
    clearTimeout: () => {},
  };
  const close = showLevelUpOverlay(8, env);
  assert.equal(typeof close, 'function');
  const overlay = doc.els.find((e) => e.className === 'lvlup');
  assert.ok(overlay);
  assert.match(overlay.innerHTML, /LEVEL UP!/);
  assert.match(overlay.innerHTML, /Toque para continuar/);
  assert.ok(scheduled.includes(LEVEL_UP_TIMES.autoCloseMs));
  // Sem documento, não faz nada e não quebra.
  assert.equal(typeof showLevelUpOverlay(8, { document: null }), 'function');
});
