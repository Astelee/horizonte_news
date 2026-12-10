// Testes dos avatares Premium do portal (item 1 — paridade site↔app).
// Cobre o catálogo (22 defs, espelho de premium_avatars_config.dart), a
// trava por tier, equipar/desequipar, o modelo da galeria e a arte em
// canvas (contexto 2D falso, como tests/portal/pets-art.test.mjs).
// Rodar:  TZ=America/Fortaleza node --test tests/portal/premium-avatars.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PREMIUM_AVATARS, premiumAvatarByKey, premiumAvatarById, canEquipPremiumAvatar,
  activePremiumAvatarFor, equipPremiumAvatar, buildPremiumAvatarsModel,
  drawPremiumAvatarMotif, renderPremiumAvatarCanvas, premiumAvatarCanvasHtml,
  paintPremiumAvatarCanvases, PAV_ANIM_MS, PAV_FAST_MS,
} from '../../public/portal/js/premium-avatars.js';

const proXp = { premiumTier: 'pro' }; // sem expiração = ativo
const ultraXp = { premiumTier: 'ultra', premiumExpiresAt: '2999-01-01T00:00:00Z' };
const expiredXp = { premiumTier: 'pro', premiumExpiresAt: '2020-01-01T00:00:00Z' };
const freeXp = { premiumTier: 'none' };

// ── Catálogo ────────────────────────────────────────────────────────────────
test('catálogo: 22 avatares (6 PRO + 16 ULTRA), chaves únicas, gradiente e motivo', () => {
  assert.equal(PREMIUM_AVATARS.length, 22);
  assert.equal(PREMIUM_AVATARS.filter((a) => a.minTier === 'pro').length, 6);
  assert.equal(PREMIUM_AVATARS.filter((a) => a.minTier === 'ultra').length, 16);
  const keys = PREMIUM_AVATARS.map((a) => a.key);
  assert.equal(new Set(keys).size, 22);
  for (const a of PREMIUM_AVATARS) {
    assert.match(a.key, /^premium_/);
    assert.equal(typeof a.id, 'string');
    assert.ok(a.name.length > 0, a.key);
    assert.ok(a.description.length > 0, a.key);
    assert.equal(a.gradient.length, 2, a.key);
    for (const c of a.gradient) assert.match(c, /^#[0-9A-Fa-f]{6}$/, a.key);
    assert.match(a.accent, /^#[0-9A-Fa-f]{6}$/, a.key);
    assert.equal(typeof a.motif, 'string');
  }
  assert.equal(premiumAvatarByKey('premium_nova_aurora')?.id, 'novaAurora');
  assert.equal(premiumAvatarById('coroaImperial')?.key, 'premium_coroa_imperial');
  assert.equal(premiumAvatarByKey('premium_inexistente'), null);
});

// ── Trava por tier ──────────────────────────────────────────────────────────
test('canEquipPremiumAvatar: PRO equipa os 6 da coleção original; ULTRA, os 22', () => {
  const pro = premiumAvatarByKey('premium_nova_aurora');
  const ultra = premiumAvatarByKey('premium_coroa_imperial');
  assert.equal(canEquipPremiumAvatar(pro, 'pro'), true);
  assert.equal(canEquipPremiumAvatar(pro, 'ultra'), true);
  assert.equal(canEquipPremiumAvatar(ultra, 'pro'), false);
  assert.equal(canEquipPremiumAvatar(ultra, 'ultra'), true);
  assert.equal(canEquipPremiumAvatar(pro, 'none'), false);
  assert.equal(canEquipPremiumAvatar(ultra, 'none'), false);
  assert.equal(canEquipPremiumAvatar(null, 'ultra'), false);
  assert.equal(canEquipPremiumAvatar(pro, 'invalido'), false);
});

test('activePremiumAvatarFor: só equipado + assinatura ativa + tier suficiente', () => {
  assert.equal(activePremiumAvatarFor({ equippedKey: 'premium_nova_aurora', xp: proXp })?.id, 'novaAurora');
  assert.equal(activePremiumAvatarFor({ equippedKey: 'premium_coroa_imperial', xp: ultraXp })?.id, 'coroaImperial');
  assert.equal(activePremiumAvatarFor({ equippedKey: 'premium_coroa_imperial', xp: proXp }), null); // ULTRA com PRO
  assert.equal(activePremiumAvatarFor({ equippedKey: 'premium_nova_aurora', xp: expiredXp }), null); // expirado
  assert.equal(activePremiumAvatarFor({ equippedKey: 'premium_nova_aurora', xp: freeXp }), null);
  assert.equal(activePremiumAvatarFor({ equippedKey: 'premium_inexistente', xp: ultraXp }), null);
  assert.equal(activePremiumAvatarFor({ equippedKey: null, xp: ultraXp }), null);
  assert.equal(activePremiumAvatarFor({ equippedKey: 'premium_nova_aurora', tier: 'pro' })?.id, 'novaAurora');
  assert.equal(activePremiumAvatarFor({ equippedKey: 'premium_nova_aurora', tier: 'none' }), null);
});

// ── Equipar / desequipar ────────────────────────────────────────────────────
test('equipPremiumAvatar: grava a chave; desequipar grava null; bloqueado e desconhecido lançam', async () => {
  const saved = [];
  const save = async (uid, key) => saved.push([uid, key]);
  assert.equal(await equipPremiumAvatar({ key: 'premium_nova_aurora', tier: 'pro', uid: 'u1', save }), 'premium_nova_aurora');
  assert.deepEqual(saved, [['u1', 'premium_nova_aurora']]);
  assert.equal(await equipPremiumAvatar({ key: null, tier: 'pro', uid: 'u1', save }), null);
  assert.deepEqual(saved.at(-1), ['u1', null]);
  await assert.rejects(() => equipPremiumAvatar({ key: 'premium_coroa_imperial', tier: 'pro', uid: 'u1', save }), /avatar-locked/);
  await assert.rejects(() => equipPremiumAvatar({ key: 'premium_inexistente', tier: 'ultra', uid: 'u1', save }), /avatar-unknown/);
  await assert.rejects(() => equipPremiumAvatar({ key: 'premium_nova_aurora', tier: 'ultra', uid: '', save }), /no-user/);
});

// ── Modelo da galeria ───────────────────────────────────────────────────────
test('buildPremiumAvatarsModel: 22 itens, trava e equipado por item, banner por tier', () => {
  const free = buildPremiumAvatarsModel({ tier: 'none', equippedKey: null });
  assert.equal(free.items.length, 22);
  assert.equal(free.items.every((i) => i.canEquip === false), true);
  assert.match(free.banner.title, /Exclusivo/);
  const pro = buildPremiumAvatarsModel({ tier: 'pro', equippedKey: 'premium_nova_aurora' });
  assert.equal(pro.items.filter((i) => i.canEquip).length, 6);
  assert.equal(pro.items.find((i) => i.def.key === 'premium_nova_aurora').isEquipped, true);
  assert.match(pro.banner.subtitle, /ULTRA/);
  const ultra = buildPremiumAvatarsModel({ tier: 'ultra', equippedKey: 'premium_coroa_imperial' });
  assert.equal(ultra.items.filter((i) => i.canEquip).length, 22);
  assert.equal(ultra.items.find((i) => i.def.key === 'premium_coroa_imperial').isEquipped, true);
  assert.match(ultra.banner.title, /ULTRA/);
});

// ── Arte em canvas ──────────────────────────────────────────────────────────
function fakeCtx() {
  const calls = [];
  const gradient = { addColorStop(...args) { calls.push(['addColorStop', ...args]); } };
  const methods = ['save', 'restore', 'translate', 'scale', 'rotate',
    'beginPath', 'moveTo', 'lineTo', 'quadraticCurveTo', 'bezierCurveTo',
    'arc', 'closePath', 'fill', 'stroke', 'clip', 'clearRect', 'setTransform',
    'fillRect', 'strokeRect', 'ellipse'];
  const g = { calls };
  for (const m of methods) g[m] = (...args) => { calls.push([m, ...args]); };
  g.createLinearGradient = (...args) => { calls.push(['createLinearGradient', ...args]); return gradient; };
  g.createRadialGradient = (...args) => { calls.push(['createRadialGradient', ...args]); return gradient; };
  return g;
}
const fakeCanvas = (ctx) => ({ width: 0, height: 0, style: {}, getContext: (k) => (k === '2d' ? ctx : null) });

test('drawPremiumAvatarMotif: não lança para os 22 motivos e desenha algo', () => {
  for (const def of PREMIUM_AVATARS) {
    const g = fakeCtx();
    assert.doesNotThrow(() => drawPremiumAvatarMotif(g, def, 0.3), def.key);
    assert.ok(g.calls.length > 3, `${def.key}: esperava chamadas de desenho`);
  }
  assert.doesNotThrow(() => drawPremiumAvatarMotif(fakeCtx(), { gradient: ['#000000', '#FFFFFF'], accent: '#FF0000', motif: 'inexistente' }, 0));
});

test('renderPremiumAvatarCanvas: dimensiona o canvas e desenha fundo + motivo', () => {
  const ctx = fakeCtx();
  const cv = fakeCanvas(ctx);
  const def = premiumAvatarByKey('premium_fenix_eletrica');
  renderPremiumAvatarCanvas(cv, def, { size: 96, time: 0 });
  assert.equal(cv.width, 96);
  assert.equal(cv.height, 96);
  assert.equal(cv.style.width, '96px');
  assert.ok(ctx.calls.some(([m]) => m === 'createRadialGradient'));
  assert.ok(ctx.calls.length > 10);
  renderPremiumAvatarCanvas(null, def); // sem canvas: não lança
  renderPremiumAvatarCanvas(cv, null); // sem def: não lança
});

test('premiumAvatarCanvasHtml: marca o canvas com a chave e o tamanho', () => {
  const def = premiumAvatarByKey('premium_lobo_espectral');
  const html = premiumAvatarCanvasHtml(def, 60);
  assert.match(html, /data-premium-avatar="premium_lobo_espectral"/);
  assert.match(html, /data-premium-size="60"/);
  assert.equal(premiumAvatarCanvasHtml(null), '');
});

test('paintPremiumAvatarCanvases: pinta os canvas marcados e ignora chave desconhecida', () => {
  const ctxA = fakeCtx(), ctxB = fakeCtx();
  const cvA = { ...fakeCanvas(ctxA), dataset: { premiumAvatar: 'premium_nova_aurora', premiumSize: '96' } };
  const cvB = { ...fakeCanvas(ctxB), dataset: { premiumAvatar: 'premium_inexistente', premiumSize: '96' } };
  const root = { querySelectorAll: (sel) => (sel === 'canvas[data-premium-avatar]' ? [cvA, cvB] : []) };
  paintPremiumAvatarCanvases(root);
  assert.ok(ctxA.calls.length > 10);
  assert.equal(ctxB.calls.length, 0);
  paintPremiumAvatarCanvases(null); // sem root: não lança
  paintPremiumAvatarCanvases({}); // sem querySelectorAll: não lança
});

// ── Bug 3: fundo escuro, animação, selo dourado e pílula EQUIPAR ───────────
import fs from 'node:fs';
import {
  PREMIUM_AVATARS_CSS, pillHtml,
  startPremiumAvatarAnim, stopPremiumAvatarAnim,
} from '../../public/portal/js/premium-avatars.js';

const pavSrc = fs.readFileSync(new URL('../../public/portal/js/premium-avatars.js', import.meta.url), 'utf8');

test('catálogo: todo avatar tem bg escuro (disco do app), 2 hex válidos', () => {
  for (const a of PREMIUM_AVATARS) {
    assert.equal(Array.isArray(a.bg) && a.bg.length, 2, a.key);
    for (const c of a.bg) assert.match(c, /^#[0-9A-Fa-f]{6}$/, a.key);
  }
  assert.deepEqual(premiumAvatarByKey('premium_orquidea_lunar').bg, ['#2A1A38', '#0F0A14']);
  assert.deepEqual(premiumAvatarByKey('premium_nova_aurora').bg, ['#2A0F00', '#000000']);
  assert.deepEqual(premiumAvatarByKey('premium_fenix_ouro_rosa').bg, ['#2E1A22', '#120A0D']);
  assert.deepEqual(premiumAvatarByKey('premium_deusa_estelar').bg, ['#1A237E', '#05061A']);
});

test('renderPremiumAvatarCanvas: fundo é o bg escuro, não o gradiente claro', () => {
  for (const def of PREMIUM_AVATARS) {
    const ctx = fakeCtx();
    renderPremiumAvatarCanvas(fakeCanvas(ctx), def, { size: 96, time: 0 });
    const stops = ctx.calls.filter(([m]) => m === 'addColorStop').map(([, , color]) => color);
    assert.ok(stops.length >= 2, `${def.key}: esperava stops de gradiente`);
    assert.equal(stops[0], def.bg[0], `${def.key}: stop 0 deve ser o bg escuro`);
    assert.equal(stops[1], def.bg[1], `${def.key}: stop 1 deve ser o bg escuro`);
  }
  // Orquídea: o gradiente claro (#CE93D8) NÃO pode ser o fundo.
  const ctx = fakeCtx();
  renderPremiumAvatarCanvas(fakeCanvas(ctx), premiumAvatarByKey('premium_orquidea_lunar'), { size: 96, time: 0 });
  const stops = ctx.calls.filter(([m]) => m === 'addColorStop').map(([, , color]) => color);
  assert.equal(stops[0], '#2A1A38');
  assert.notEqual(stops[0], '#CE93D8');
});

test('drawPremiumAvatarMotif: quadro 0 ≠ quadro 0.5 para TODOS os 22 motivos', () => {
  for (const def of PREMIUM_AVATARS) {
    const g0 = fakeCtx();
    drawPremiumAvatarMotif(g0, def, 0);
    const g1 = fakeCtx();
    drawPremiumAvatarMotif(g1, def, 0.5);
    assert.notDeepEqual(g1.calls, g0.calls, `${def.key}: motivo não usa t (travado)`);
  }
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

test('startPremiumAvatarAnim: agenda rAF e redesenha com t crescente; stop cancela', () => {
  const { queue, cancelled, restore } = stubRaf();
  try {
    const ctx = fakeCtx();
    const cv = { ...fakeCanvas(ctx), dataset: { premiumAvatar: 'premium_orquidea_lunar', premiumSize: '96' } };
    const root = { querySelectorAll: (sel) => (sel === 'canvas[data-premium-avatar]' ? [cv] : []) };
    startPremiumAvatarAnim(root);
    const afterStatic = ctx.calls.length;
    assert.ok(afterStatic > 10, 'quadro inicial 0.12 desenhado');
    assert.equal(queue.length, 1, 'loop agendado');
    queue.shift().cb(1000); // t = 0.2
    assert.ok(ctx.calls.length > afterStatic, 'redesenhou no quadro 0.2');
    const afterFirst = ctx.calls.length;
    assert.equal(queue.length, 1, 'loop reagendado');
    queue.shift().cb(2000); // t = 0.4
    assert.ok(ctx.calls.length > afterFirst, 'redesenhou no quadro 0.4');
    stopPremiumAvatarAnim();
    assert.ok(cancelled.length >= 1, 'cancelAnimationFrame chamado');
    assert.equal(queue.length, 0);
  } finally {
    restore();
    stopPremiumAvatarAnim();
  }
});

test('startPremiumAvatarAnim: com prefers-reduced-motion, quadro estático e sem loop', () => {
  const { queue, restore } = stubRaf();
  const savedMm = globalThis.matchMedia;
  globalThis.matchMedia = () => ({ matches: true });
  try {
    const ctx = fakeCtx();
    const cv = { ...fakeCanvas(ctx), dataset: { premiumAvatar: 'premium_nova_aurora', premiumSize: '96' } };
    const root = { querySelectorAll: () => [cv] };
    startPremiumAvatarAnim(root);
    assert.ok(ctx.calls.length > 10, 'quadro estático desenhado');
    assert.equal(queue.length, 0, 'nenhum rAF com movimento reduzido');
  } finally {
    globalThis.matchMedia = savedMm;
    restore();
    stopPremiumAvatarAnim();
  }
});

test('selo ULTRA: dourado com coroa no canto superior esquerdo, sem roxo', () => {
  assert.ok(PREMIUM_AVATARS_CSS.includes('#F2B705'), 'dourado #F2B705');
  assert.ok(PREMIUM_AVATARS_CSS.includes('#E08E00'), 'dourado #E08E00');
  assert.match(PREMIUM_AVATARS_CSS, /\.pav__seal\{[^}]*top:8px;left:8px/, 'selo no canto superior esquerdo');
  assert.match(PREMIUM_AVATARS_CSS, /\.pav__seal\{[^}]*border:1\.4px solid #000/, 'borda preta 1.4px');
  assert.equal(PREMIUM_AVATARS_CSS.includes('#7b1fa2'), false, 'roxo antigo removido');
  assert.equal(PREMIUM_AVATARS_CSS.includes('pav__seal--pro'), false, '.pav__seal--pro removido');
  assert.match(pavSrc, /CROWN_SVG\}ULTRA/, 'selo com coroa SVG inline');
});

test('pillHtml: EQUIPADO com check, EQUIPAR, ULTRA e PREMIUM com cadeado', () => {
  assert.match(pillHtml({ isEquipped: true, canEquip: true, tier: 'ultra' }), /pav__check.*EQUIPADO/);
  assert.equal(pillHtml({ isEquipped: false, canEquip: true, tier: 'pro' }), 'EQUIPAR');
  assert.match(pillHtml({ isEquipped: false, canEquip: false, tier: 'pro' }), /ULTRA/);
  assert.match(pillHtml({ isEquipped: false, canEquip: false, tier: 'none' }), /PREMIUM/);
  assert.match(pillHtml({ isEquipped: false, canEquip: false, tier: 'pro' }), /<svg/, 'cadeado no bloqueado');
});

test('galeria: pílula EQUIPAR, sem o texto "Toque para equipar"; card bloqueado com cadeado e opacidade do app', () => {
  assert.equal(pavSrc.includes('Toque para equipar'), false);
  assert.ok(pavSrc.includes('EQUIPAR'));
  assert.match(pavSrc, /pav__lock/, 'cadeado SVG no card bloqueado');
  assert.match(PREMIUM_AVATARS_CSS, /\.pav__card--locked\{opacity:\.55/, 'opacidade .55 como o app');
  assert.ok(pavSrc.includes('startPremiumAvatarAnim($app)'), 'galeria liga o loop');
  assert.ok(pavSrc.includes('stopPremiumAvatarAnim()'), 'cleanup da galeria para o loop');
});

test('avatar equipado: auth-ui e comentários ligam o loop global após repintar', () => {
  const authSrc = fs.readFileSync(new URL('../../public/portal/js/auth-ui.js', import.meta.url), 'utf8');
  const commentsSrc = fs.readFileSync(new URL('../../public/portal/js/comments.js', import.meta.url), 'utf8');
  assert.equal((authSrc.match(/startPremiumAvatarAnim\(\);/g) || []).length, 4, 'auth-ui: 4 pontos (cabeçalho, perfil, ranking x2)');
  assert.equal((commentsSrc.match(/startPremiumAvatarAnim\(\);/g) || []).length, 2, 'comments: lista e perfil');
});

// ── Bug 3 (continuação): movimento VISÍVEL, não só quadro 0 ≠ quadro 0.5 ──
// A PR #27 provava só que o quadro 0 diferia do quadro 0.5 — mas com um
// único ciclo de 5 s quase todo motivo se mexia < 2 px em 0,5 s, e dois
// quadros com 10 s de diferença eram IDÊNTICOS (10 s = 2 ciclos exatos).
// Foi exatamente o que a verificação ao vivo mediu (0,23% de pixels).
// Estes testes medem deslocamento geométrico real (em px, canvas 96) e
// falham no código da PR #27: exigem ≥ 2 px de deslocamento em 0,5 s de
// relógio para TODOS os motivos, e diferença nos intervalos de 6 s e 10 s
// usados na verificação ao vivo.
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
    setTransform() {},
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
// Quadro do motivo em px (canvas 96, como a galeria), dado o tempo de
// relógio em segundos: slow = ciclo lento, fast = ciclo rápido, com os
// períodos reais do loop (importados do módulo, sem duplicar número).
const motifFrame = (def, seconds) => {
  const g = geometryCtx();
  g.translate(48, 48);
  g.scale(40, 40);
  drawPremiumAvatarMotif(g, def, ((seconds * 1000 % PAV_ANIM_MS) / PAV_ANIM_MS), ((seconds * 1000 % PAV_FAST_MS) / PAV_FAST_MS));
  return g.points;
};
const maxPointDisp = (a, b) => {
  let m = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    m = Math.max(m, Math.hypot(a[i][0] - b[i][0], a[i][1] - b[i][1]));
  }
  return m;
};

test('movimento visível: todo motivo desloca ≥ 2 px em 0,5 s de relógio', () => {
  for (const def of PREMIUM_AVATARS) {
    const d = maxPointDisp(motifFrame(def, 0), motifFrame(def, 0.5));
    assert.ok(d >= 2, `${def.key}: só ${d.toFixed(2)} px em 0,5 s — imperceptível`);
  }
});

test('sem aliasing: quadros com 6 s e 10 s de diferença não são idênticos', () => {
  for (const def of PREMIUM_AVATARS) {
    const base = motifFrame(def, 0);
    const d6 = maxPointDisp(base, motifFrame(def, 6));
    const d10 = maxPointDisp(base, motifFrame(def, 10));
    assert.ok(d6 >= 2, `${def.key}: quadro +6 s só ${d6.toFixed(2)} px — igual ao vivo`);
    assert.ok(d10 >= 2, `${def.key}: quadro +10 s só ${d10.toFixed(2)} px — igual ao vivo`);
  }
});

test('loop: quadros do rAF com 0,7 s de diferença deslocam ≥ 2 px em todos os 22', () => {
  const { queue, restore } = stubRaf();
  try {
    const canvases = PREMIUM_AVATARS.map((def) => {
      const ctx = geometryCtx();
      return { ...fakeCanvas(ctx), dataset: { premiumAvatar: def.key, premiumSize: '96' }, __ctx: ctx };
    });
    const root = { querySelectorAll: (sel) => (sel === 'canvas[data-premium-avatar]' ? canvases : []) };
    startPremiumAvatarAnim(root);
    assert.equal(queue.length, 1, 'loop agendado');
    queue.shift().cb(1000);
    const before = canvases.map((cv) => cv.__ctx.points.map((p) => [...p]));
    queue.shift().cb(1700); // +0,7 s: slow +0,14, fast +0,5
    assert.equal(queue.length, 1, 'loop reagendado');
    for (let i = 0; i < canvases.length; i++) {
      const d = maxPointDisp(before[i], canvases[i].__ctx.points);
      assert.ok(d >= 2, `${PREMIUM_AVATARS[i].key}: loop só ${d.toFixed(2)} px em 0,7 s`);
    }
  } finally {
    restore();
    stopPremiumAvatarAnim();
  }
});

test('galeria logada: PRO vê EQUIPAR nos 6 PRO e ULTRA nos 16 ULTRA; ULTRA equipa os 22', () => {
  const pro = buildPremiumAvatarsModel({ tier: 'pro', equippedKey: null });
  const proPills = pro.items.map((i) => pillHtml({ isEquipped: i.isEquipped, canEquip: i.canEquip, tier: 'pro' }));
  assert.equal(proPills.filter((p) => p === 'EQUIPAR').length, 6);
  assert.equal(proPills.filter((p) => p.includes('ULTRA')).length, 16);
  assert.ok(pro.items.filter((i) => i.def.minTier === 'pro').every((i) => i.canEquip));
  assert.ok(pro.items.filter((i) => i.def.minTier === 'ultra').every((i) => !i.canEquip));
  const ultra = buildPremiumAvatarsModel({ tier: 'ultra', equippedKey: 'premium_coroa_imperial' });
  assert.equal(ultra.items.filter((i) => i.canEquip).length, 22);
  assert.equal(pillHtml({ isEquipped: true, canEquip: true, tier: 'ultra' }).includes('EQUIPADO'), true);
  const free = buildPremiumAvatarsModel({ tier: 'none', equippedKey: null });
  assert.equal(free.items.filter((i) => i.canEquip).length, 0);
  assert.ok(free.items.every((i) => pillHtml({ isEquipped: false, canEquip: false, tier: 'none' }).includes('PREMIUM')));
});
