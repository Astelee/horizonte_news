// Testes da arte dos pets do portal (public/portal/js/pets-art.js).
// Node não tem canvas: usa um contexto 2D FALSO que grava as chamadas,
// no mesmo estilo de tests/portal/drawer.test.mjs (módulos puros, sem DOM).
// Rodar:  node --test tests/portal/pets-art.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PETS } from '../../public/portal/js/pets-data.js';
import { drawPet, renderPetCanvas } from '../../public/portal/js/pets-art.js';

/** Contexto 2D falso: todos os métodos usados por pets-art.js, gravando chamadas. */
function fakeCtx() {
  const calls = [];
  const gradient = {
    addColorStop(...args) { calls.push(['addColorStop', ...args]); },
  };
  const methods = ['save', 'restore', 'translate', 'scale', 'rotate',
    'beginPath', 'moveTo', 'lineTo', 'quadraticCurveTo', 'bezierCurveTo',
    'arc', 'closePath', 'fill', 'stroke', 'clip',
    'clearRect', 'setTransform', 'fillRect', 'strokeRect'];
  const g = { calls };
  for (const m of methods) {
    g[m] = (...args) => { calls.push([m, ...args]); };
  }
  g.createLinearGradient = (...args) => { calls.push(['createLinearGradient', ...args]); return gradient; };
  g.createRadialGradient = (...args) => { calls.push(['createRadialGradient', ...args]); return gradient; };
  g.measureText = () => ({ width: 0 });
  return g;
}

function fakeCanvas(ctx) {
  return {
    width: 0,
    height: 0,
    style: {},
    getContext: (kind) => (kind === '2d' ? ctx : null),
  };
}

test('drawPet não lança para CADA uma das 30 espécies e desenha algo', () => {
  assert.equal(PETS.length, 30);
  for (const pet of PETS) {
    const g = fakeCtx();
    assert.doesNotThrow(() => drawPet(g, pet, 96, { time: 0.3 }), pet.species);
    assert.ok(g.calls.length > 10, `${pet.species}: esperava chamadas de desenho`);
  }
});

test('drawPet não lança para pet desconhecido nem pet nulo', () => {
  const unknown = { id: 'pet_xx', levelRequired: 99, name: '?', description: '?', species: 'nope', primary: '#FF0000', secondary: '#00FF00', accent: '#0000FF' };
  assert.doesNotThrow(() => drawPet(fakeCtx(), unknown, 96));
  assert.doesNotThrow(() => drawPet(fakeCtx(), null, 96));
  assert.doesNotThrow(() => drawPet(fakeCtx(), undefined, 96));
  assert.doesNotThrow(() => drawPet(fakeCtx(), { species: 'fox' }, 96)); // sem cores: usa fallback
  assert.doesNotThrow(() => drawPet(fakeCtx(), PETS[0], 96, { time: 0 }));
  assert.doesNotThrow(() => drawPet(fakeCtx(), PETS[0], 96, { time: 1 }));
  assert.doesNotThrow(() => drawPet(fakeCtx(), PETS[0], 96, { time: 0.5 }));
});

test('drawPet com dimmed=true não lança (pet bloqueado)', () => {
  for (const pet of PETS) {
    assert.doesNotThrow(() => drawPet(fakeCtx(), pet, 96, { dimmed: true, time: 0.7 }), pet.species);
  }
  const g = fakeCtx();
  drawPet(g, PETS[0], 96, { dimmed: true });
  assert.ok(g.calls.some(([m]) => m === 'save'), 'usa save/restore');
});

test('drawPet com contexto inválido não lança', () => {
  assert.doesNotThrow(() => drawPet(null, PETS[0], 96));
  assert.doesNotThrow(() => drawPet(undefined, PETS[0], 96));
  assert.doesNotThrow(() => drawPet({}, PETS[0], 96));
});

test('renderPetCanvas com canvas nulo não lança', () => {
  assert.doesNotThrow(() => renderPetCanvas(null, PETS[0]));
  assert.doesNotThrow(() => renderPetCanvas(undefined, PETS[0]));
  assert.doesNotThrow(() => renderPetCanvas(null, null));
});

test('renderPetCanvas ajusta o tamanho e desenha o pet', () => {
  const ctx = fakeCtx();
  const canvas = fakeCanvas(ctx);
  renderPetCanvas(canvas, PETS[0], { size: 64 });
  assert.equal(canvas.width, 64);
  assert.equal(canvas.height, 64);
  assert.equal(canvas.style.width, '64px');
  assert.equal(canvas.style.height, '64px');
  assert.ok(ctx.calls.length > 10, 'desenhou o pet');

  const def = fakeCanvas(fakeCtx());
  renderPetCanvas(def, PETS[29]);
  assert.equal(def.width, 96); // default 96
  assert.equal(def.height, 96);
});
