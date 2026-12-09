// Testes do seletor "Personalizar nome" do portal.
// Rodar:  node --test tests/portal/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  NAME_COLORS, EFFECTS, INTENSITIES,
  parseNameStyle, isPremiumActive, styleToMap, sameNameStyle,
  styledNameHtml, paintNameCanvases, stopNameCanvases,
  canOpenNameStyleSelector, nameSeed,
} from '../../public/portal/js/name-style.js';

const NOW = Date.now();
const PRO = { premiumTier: 'pro' };
const PRO_FUTURE = { premiumTier: 'pro', premiumExpiresAt: new Date(NOW + 86400000) };
const ULTRA_FUTURE = { premiumTier: 'ultra', premiumExpiresAt: NOW + 86400000 };
const PRO_EXPIRED = { premiumTier: 'pro', premiumExpiresAt: new Date(NOW - 1000) };

test('catálogo de cores: 7 cores do app, na ordem, com hex válidos', () => {
  assert.deepEqual(NAME_COLORS.map((c) => c.id), ['blue', 'gold', 'purple', 'red', 'green', 'pink', 'cyan']);
  for (const c of NAME_COLORS) {
    assert.ok(c.label, c.id);
    assert.match(c.primary, /^#[0-9A-Fa-f]{6}$/, c.id);
    assert.match(c.secondary, /^#[0-9A-Fa-f]{6}$/, c.id);
  }
  assert.equal(NAME_COLORS.find((c) => c.id === 'gold').primary, '#FFC94D');
  assert.equal(NAME_COLORS.find((c) => c.id === 'blue').secondary, '#A5D0FF');
});

test('efeitos: 4 combináveis com label e hint em pt-BR', () => {
  assert.deepEqual(EFFECTS.map((e) => e.id), ['glow', 'gradient', 'particles', 'lightning']);
  assert.equal(EFFECTS.find((e) => e.id === 'glow').label, 'Brilho pulsante');
  assert.equal(EFFECTS.find((e) => e.id === 'gradient').hint, 'Cores que deslizam pelas letras.');
  assert.equal(EFFECTS.find((e) => e.id === 'particles').hint, 'Faíscas que sobem e brilham.');
  assert.equal(EFFECTS.find((e) => e.id === 'lightning').label, 'Raios de energia');
  for (const e of EFFECTS) assert.match(e.icon, /<svg/, e.id);
});

test('intensidades: Discreta 0.6, Normal 1.0, Intensa 1.6', () => {
  assert.deepEqual(INTENSITIES.map((i) => [i.id, i.factor]), [['subtle', 0.6], ['normal', 1.0], ['intense', 1.6]]);
  assert.equal(INTENSITIES.find((i) => i.id === 'subtle').label, 'Discreta');
  assert.equal(INTENSITIES.find((i) => i.id === 'intense').label, 'Intensa');
});

test('isPremiumActive: pro/ultra vigentes; vencido ou sem plano → false', () => {
  assert.equal(isPremiumActive(PRO, NOW), true); // sem expiração = vigente
  assert.equal(isPremiumActive(PRO_FUTURE, NOW), true);
  assert.equal(isPremiumActive(ULTRA_FUTURE, NOW), true);
  assert.equal(isPremiumActive(PRO_EXPIRED, NOW), false);
  assert.equal(isPremiumActive({ premiumTier: 'none' }, NOW), false);
  assert.equal(isPremiumActive({}, NOW), false);
  assert.equal(isPremiumActive(null, NOW), false);
  assert.equal(isPremiumActive(undefined, NOW), false);
});

test('isPremiumActive: premiumExpiresAt em todos os formatos', () => {
  // Timestamp do Firestore (.toDate())
  assert.equal(isPremiumActive({ premiumTier: 'pro', premiumExpiresAt: { toDate: () => new Date(NOW + 1000) } }, NOW), true);
  assert.equal(isPremiumActive({ premiumTier: 'pro', premiumExpiresAt: { toDate: () => new Date(NOW - 1000) } }, NOW), false);
  // Date
  assert.equal(isPremiumActive({ premiumTier: 'ultra', premiumExpiresAt: new Date(NOW + 1000) }, NOW), true);
  assert.equal(isPremiumActive({ premiumTier: 'ultra', premiumExpiresAt: new Date(NOW - 1000) }, NOW), false);
  // número (ms)
  assert.equal(isPremiumActive({ premiumTier: 'pro', premiumExpiresAt: NOW + 1000 }, NOW), true);
  assert.equal(isPremiumActive({ premiumTier: 'pro', premiumExpiresAt: NOW - 1000 }, NOW), false);
  // {seconds}
  assert.equal(isPremiumActive({ premiumTier: 'pro', premiumExpiresAt: { seconds: Math.floor((NOW + 1000) / 1000) } }, NOW), true);
  assert.equal(isPremiumActive({ premiumTier: 'pro', premiumExpiresAt: { seconds: Math.floor((NOW - 10000) / 1000) } }, NOW), false);
});

test('parseNameStyle: premium vencido → null, mesmo com estilo gravado', () => {
  const raw = { color: 'purple', effects: ['glow'], intensity: 'intense' };
  assert.equal(parseNameStyle(raw, PRO_EXPIRED), null);
  assert.equal(parseNameStyle(raw, {}), null);
  assert.equal(parseNameStyle(raw, null), null);
});

test('parseNameStyle: sem estilo gravado → null; mapa vazio → padrão dourado', () => {
  assert.equal(parseNameStyle(null, PRO), null);
  assert.equal(parseNameStyle(undefined, PRO), null);
  assert.equal(parseNameStyle('gold', PRO), null);
  assert.deepEqual(parseNameStyle({}, PRO), { colorId: 'gold', effects: [], intensity: 'normal' });
});

test('parseNameStyle: cor desconhecida → gold; efeitos desconhecidos ignorados; intensidade desconhecida → normal', () => {
  const parsed = parseNameStyle({ color: 'inexistente', effects: ['glow', 'efeito-falso', 'particles', 'glow'], intensity: 'turbo' }, PRO);
  assert.equal(parsed.colorId, 'gold');
  assert.deepEqual(parsed.effects, ['glow', 'particles']);
  assert.equal(parsed.intensity, 'normal');
});

test('parseNameStyle: lê estilo válido e ordena efeitos na ordem canônica', () => {
  const parsed = parseNameStyle({ color: 'cyan', effects: ['lightning', 'glow'], intensity: 'subtle' }, PRO_FUTURE);
  assert.deepEqual(parsed, { colorId: 'cyan', effects: ['glow', 'lightning'], intensity: 'subtle' });
});

test('styleToMap: ids de efeitos ordenados, cor e intensidade preservadas', () => {
  assert.deepEqual(
    styleToMap({ colorId: 'pink', effects: ['particles', 'glow'], intensity: 'intense' }),
    { color: 'pink', effects: ['glow', 'particles'], intensity: 'intense' });
  assert.deepEqual(
    styleToMap({ colorId: 'red', effects: new Set(['lightning']), intensity: 'subtle' }),
    { color: 'red', effects: ['lightning'], intensity: 'subtle' });
  assert.equal(styleToMap(null), null);
});

test('styleToMap: desconhecidos viram fallback (gold / normal / ignorados)', () => {
  assert.deepEqual(
    styleToMap({ colorId: 'x', effects: ['glow', 'x'], intensity: 'y' }),
    { color: 'gold', effects: ['glow'], intensity: 'normal' });
});

test('sameNameStyle: compara cor, efeitos (sem ordem) e intensidade', () => {
  const a = { colorId: 'gold', effects: ['glow', 'particles'], intensity: 'normal' };
  assert.equal(sameNameStyle(a, { colorId: 'gold', effects: ['particles', 'glow'], intensity: 'normal' }), true);
  assert.equal(sameNameStyle(a, { colorId: 'blue', effects: ['glow', 'particles'], intensity: 'normal' }), false);
  assert.equal(sameNameStyle(a, { colorId: 'gold', effects: ['glow'], intensity: 'normal' }), false);
  assert.equal(sameNameStyle(a, { colorId: 'gold', effects: ['glow', 'particles'], intensity: 'intense' }), false);
  assert.equal(sameNameStyle(null, null), true);
  assert.equal(sameNameStyle(a, null), false);
  assert.equal(sameNameStyle(null, a), false);
});

test('styledNameHtml: sem estilo → span simples com o nome escapado', () => {
  assert.equal(styledNameHtml('Diego', null), '<span class="ns-name">Diego</span>');
  assert.equal(styledNameHtml('<script>alert(1)</script>', null), '<span class="ns-name">&lt;script&gt;alert(1)&lt;/script&gt;</span>');
});

test('styledNameHtml: com estilo inclui a cor e as classes de efeito', () => {
  const html = styledNameHtml('Diego', { colorId: 'gold', effects: ['glow', 'gradient'], intensity: 'normal' });
  assert.ok(html.includes('#FFC94D'), html);
  assert.ok(html.includes('ns-fx-glow'), html);
  assert.ok(html.includes('ns-fx-gradient'), html);
  assert.ok(html.includes('Diego'), html);
  assert.ok(!html.includes('<canvas'), html); // glow/gradient não usam canvas
});

test('styledNameHtml: escapa o nome mesmo com estilo e inclui canvas de partículas/raios', () => {
  const html = styledNameHtml('A <b>Teste</b>', { colorId: 'blue', effects: ['particles', 'lightning'], intensity: 'intense' });
  assert.ok(html.includes('A &lt;b&gt;Teste&lt;/b&gt;'), html);
  assert.ok(!html.includes('<b>Teste</b>'), html);
  assert.ok(html.includes('data-ns-effect="particles"'), html);
  assert.ok(html.includes('data-ns-effect="lightning"'), html);
  assert.ok(html.includes('data-ns-factor="1.6"'), html); // intensa
  assert.ok(html.includes('#4C8DFF'), html);
});

test('styledNameHtml: intensidade discreta usa fator 0.6', () => {
  const html = styledNameHtml('Diego', { colorId: 'red', effects: ['glow'], intensity: 'subtle' });
  assert.ok(html.includes('--ns-f:0.6'), html);
});

test('nameSeed: determinístico por nome, diferente entre nomes', () => {
  assert.equal(nameSeed('Diego'), nameSeed('Diego'));
  assert.notEqual(nameSeed('Diego'), nameSeed('Maria'));
  assert.ok(Number.isInteger(nameSeed('Diego')) && nameSeed('Diego') > 0);
});

test('canOpenNameStyleSelector: função pura que decide se o seletor abre', () => {
  assert.equal(canOpenNameStyleSelector(PRO), true);
  assert.equal(canOpenNameStyleSelector(ULTRA_FUTURE), true);
  assert.equal(canOpenNameStyleSelector(PRO_EXPIRED), false);
  assert.equal(canOpenNameStyleSelector({}), false);
  assert.equal(canOpenNameStyleSelector(null), false);
});

test('paintNameCanvases sem DOM não quebra; stopNameCanvases não quebra', () => {
  assert.equal(paintNameCanvases(), 0);
  assert.equal(paintNameCanvases(null), 0);
  stopNameCanvases(); // sem loop ativo: não lança
});
