// Auras de nível — porte fiel de lib/widgets/level_aura.dart (app Android) para Canvas 2D.
// Mesma geometria, mesmas cores, mesmas camadas por raridade/tier e o mesmo ciclo de 12 s.
// Desenhada ATRÁS da foto. Avatares < 48 px usam a versão "lite" (igual ao app).

import { AURA_SPECS, rarityIndex } from './levels.js';

const TAU = Math.PI * 2;
const LITE_MIN_EXTENT = 0.24;
const CYCLE_MS = 12000;
const WHITE = [255, 255, 255, 1];

// ── Cores: [r, g, b, a] ─────────────────────────────────────────────────────
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), 1];
const wo = (c, a) => [c[0], c[1], c[2], a]; // withOpacity
const css = (c, a = c[3]) => `rgba(${c[0]},${c[1]},${c[2]},${Math.min(1, Math.max(0, a))})`;
function hsv(h, s, v, a = 1) {
  h = ((h % 360) + 360) % 360;
  const c = v * s, x2 = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c;
  const [r, g, b] = h < 60 ? [c, x2, 0] : h < 120 ? [x2, c, 0] : h < 180 ? [0, c, x2] : h < 240 ? [0, x2, c] : h < 300 ? [x2, 0, c] : [c, 0, x2];
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255), a];
}
function rainbow(t, alpha, n = 7) {
  const list = [];
  for (let i = 0; i < n; i++) list.push(hsv((i * 360) / n + t * 360, 0.75, 1, op(alpha)));
  list.push(list[0]);
  return list;
}

const SPECS = AURA_SPECS.map(([ext, cols, tier]) => ({ ext, colors: cols.map(hex), tier }));
const specFor = (level) => SPECS[Math.min(30, Math.max(1, level)) - 1];

/** Fração do avatar que a aura ocupa fora da foto, por lado (igual ao LevelAura.extentFor). */
export function auraExtent(level, avatarSize, scale = 1) {
  const ext = specFor(level).ext * scale;
  return avatarSize < 48 ? Math.max(ext, LITE_MIN_EXTENT) : ext;
}

// ── Utilidades matemáticas ──────────────────────────────────────────────────
const h = (seed) => { const v = Math.sin(seed * 12.9898 + 78.233) * 43758.5453; return v - Math.floor(v); };
const frac = (v) => v - Math.floor(v);
const op = (a) => Math.min(1, Math.max(0, a));

class Ctx {
  constructor(g, size, avatarSize, t, colors, lite) {
    this.g = g; this.cx = size / 2; this.cy = size / 2;
    this.r = avatarSize / 2; this.mr = size / 2; this.t = t; this.col = colors; this.lite = lite;
  }
  get band() { return this.mr - this.r; }
  at(f) { return this.r + this.band * f; }
  n(count) { return this.lite ? Math.max(2, Math.round(count * 0.8)) : count; }
  get aBoost() { return this.lite ? 1.25 : 1; }
  get sBoost() { return this.lite ? 1.4 : 1; }
  pt(rad, ang) { return [this.cx + Math.cos(ang) * rad, this.cy + Math.sin(ang) * rad]; }
  wave(k, phase = 0) { return 0.5 + 0.5 * Math.sin(TAU * (this.t * k + phase)); }
  spin(k) { return TAU * this.t * k; }
}

// ── Ferramentas de desenho ──────────────────────────────────────────────────
function radial(g, cx, cy, radius, stops) {
  const gr = g.createRadialGradient(cx, cy, 0, cx, cy, radius);
  for (const [o, c] of stops) gr.addColorStop(Math.min(1, Math.max(0, o)), c);
  return gr;
}
function circle(g, x, y, r) { g.beginPath(); g.arc(x, y, r, 0, TAU); }

function soft(g, p, radius, color, a) {
  if (a <= 0.01 || radius <= 0) return;
  g.fillStyle = radial(g, p[0], p[1], radius, [[0, css(color, op(a))], [1, css(color, 0)]]);
  circle(g, p[0], p[1], radius); g.fill();
}

function halo(x, color, a) {
  const outer = x.mr;
  const s2 = Math.min(0.985, (x.r * 1.08) / outer);
  const s1 = Math.min((x.r * 0.9) / outer, s2 - 0.01);
  x.g.fillStyle = radial(x.g, x.cx, x.cy, outer, [
    [s1, css(color, op(a * x.aBoost))], [s2, css(color, op(a * 0.55 * x.aBoost))], [1, css(color, 0)]]);
  circle(x.g, x.cx, x.cy, outer); x.g.fill();
}

const minStroke = (x) => (x.lite ? 1.1 : 0.8);

function ring(x, rad, stroke, color, a) {
  x.g.lineWidth = Math.max(minStroke(x), stroke * x.sBoost);
  x.g.strokeStyle = css(color, op(a * x.aBoost));
  circle(x.g, x.cx, x.cy, rad); x.g.stroke();
}

function dot(x, p, rad, color, a) {
  const al = op(a * x.aBoost);
  if (al < 0.02 || rad <= 0) return;
  rad = rad * (x.lite ? 1.3 : 1);
  if (!x.lite) {
    x.g.fillStyle = radial(x.g, p[0], p[1], rad * 2.6, [[0, css(color, al * 0.5)], [1, css(color, 0)]]);
    circle(x.g, p[0], p[1], rad * 2.6); x.g.fill();
  }
  x.g.fillStyle = css(color, al); circle(x.g, p[0], p[1], rad); x.g.fill();
  x.g.fillStyle = css(WHITE, al * 0.85); circle(x.g, p[0], p[1], rad * 0.5); x.g.fill();
}

function sparkle(x, p, size, color, a) {
  const al = op(a * x.aBoost);
  if (al < 0.03 || size <= 0) return;
  size = size * (x.lite ? 1.3 : 1);
  const [px, py] = p, g = x.g;
  if (!x.lite) soft(g, p, size * 1.1, color, al * 0.6);
  g.beginPath();
  g.moveTo(px, py - size);
  g.quadraticCurveTo(px, py, px + size, py);
  g.quadraticCurveTo(px, py, px, py + size);
  g.quadraticCurveTo(px, py, px - size, py);
  g.quadraticCurveTo(px, py, px, py - size);
  g.closePath();
  g.fillStyle = css(WHITE, al); g.fill();
}

function starPath(g, c, outer, inner, points, rot) {
  g.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const radius = i % 2 === 0 ? outer : inner;
    const a = (i / (points * 2)) * TAU + rot - Math.PI / 2;
    const px = c[0] + Math.cos(a) * radius, py = c[1] + Math.sin(a) * radius;
    if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
  }
  g.closePath();
}

function rays(x, { count, rot, inner, outer, color, halfW, alpha = 0.7, flicker = 0, k = 3 }) {
  if (outer <= inner) return;
  halfW = halfW * x.sBoost;
  x.g.fillStyle = radial(x.g, x.cx, x.cy, outer, [
    [Math.min(0.99, Math.max(0, inner / outer)), css(color, op(alpha * x.aBoost))], [1, css(color, 0)]]);
  x.g.beginPath();
  for (let i = 0; i < count; i++) {
    const a = rot + (i / count) * TAU;
    const w = flicker > 0 ? (1 - flicker) + flicker * x.wave(k, h(i + 3)) : 1;
    const len = inner + (outer - inner) * w * (0.7 + 0.3 * h(i + 11));
    const p1 = x.pt(inner, a - halfW), p2 = x.pt(inner, a + halfW), tip = x.pt(len, a);
    x.g.moveTo(p1[0], p1[1]); x.g.lineTo(tip[0], tip[1]); x.g.lineTo(p2[0], p2[1]); x.g.closePath();
  }
  x.g.fill();
}

function flames(x, { count, baseR, height, a, b, alpha = 0.85, k = 3, rot = 0 }) {
  const outer = baseR + height;
  x.g.fillStyle = radial(x.g, x.cx, x.cy, outer, [
    [Math.min(0.99, Math.max(0, baseR / outer)), css(a, op(alpha))], [1, css(b, 0)]]);
  const hw = (TAU / count) * 0.46;
  x.g.beginPath();
  for (let i = 0; i < count; i++) {
    const ang = rot + (i / count) * TAU;
    const hh = height * (0.55 + 0.45 * x.wave(k, h(i + 5)));
    const sway = Math.sin(TAU * (x.t * k + h(i + 9))) * hw * 0.9;
    const b1 = x.pt(baseR, ang - hw), b2 = x.pt(baseR, ang + hw);
    const tip = x.pt(baseR + hh, ang + sway);
    const c1 = x.pt(baseR + hh * 0.5, ang - hw * 0.9 + sway * 0.6);
    const c2 = x.pt(baseR + hh * 0.5, ang + hw * 0.9 + sway * 0.6);
    x.g.moveTo(b1[0], b1[1]);
    x.g.quadraticCurveTo(c1[0], c1[1], tip[0], tip[1]);
    x.g.quadraticCurveTo(c2[0], c2[1], b2[0], b2[1]);
    x.g.closePath();
  }
  x.g.fill();
}

function outflow(x, { count, from, to, k, size, lift = 0, alpha = 1, seed = 0 }) {
  for (let i = 0; i < count; i++) {
    const p = frac(x.t * k + h(i * 3 + seed));
    const ang = h(i * 7 + seed + 1) * TAU;
    const rad = from + (to - from) * p * (0.55 + 0.45 * h(i + seed + 2));
    const base = x.pt(rad, ang);
    const pos = [base[0] + Math.sin(TAU * (p * 2 + h(i))) * x.r * 0.05, base[1] - lift * x.r * p];
    dot(x, pos, size * (1 - 0.6 * p), x.col[i % x.col.length], Math.sin(p * Math.PI) * alpha);
  }
}

function orbit(x, { count, radius, speed, size, wobble = 0, wk = 2, twinkle = 0, alpha = 0.9, colors }) {
  const cols = colors || x.col;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU + TAU * x.t * speed;
    const rr = radius + x.band * wobble * Math.sin(TAU * (x.t * wk + i * 0.21));
    const tw = twinkle > 0 ? 0.4 + 0.6 * x.wave(twinkle, i * 0.31) : 1;
    dot(x, x.pt(rr, a), size, cols[i % cols.length], alpha * tw);
  }
}

function orbitStars(x, { count, radius, speed, size, points = 5, rainbow: rb = false }) {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU + TAU * x.t * speed;
    const rr = radius + x.band * 0.06 * Math.sin(TAU * (x.t * 2 + i * 0.3));
    const pos = x.pt(rr, a);
    const color = rb ? hsv((i * 360) / count + x.t * 360, 0.65, 1) : x.col[i % x.col.length];
    const rot = TAU * x.t * 2 + i;
    if (!x.lite) soft(x.g, pos, size * 2.2, color, 0.4);
    starPath(x.g, pos, size, size * 0.45, points, rot); x.g.fillStyle = css(color, 0.95); x.g.fill();
    starPath(x.g, pos, size * 0.5, size * 0.22, points, rot); x.g.fillStyle = css(WHITE, 0.9); x.g.fill();
  }
}

function twinkles(x, { count, fromF, toF, k, size, seed = 0 }) {
  for (let i = 0; i < count; i++) {
    const ang = h(i * 3 + 1 + seed) * TAU;
    const rad = x.at(fromF + (toF - fromF) * h(i * 5 + 2 + seed));
    const w = x.wave(k, h(i * 7 + seed));
    sparkle(x, x.pt(rad, ang), size * (0.5 + 0.5 * w), x.col[i % x.col.length], w * w * w);
  }
}

function comet(x, { radius, angle, tail, color, stroke, dir = 1, alpha = 0.9 }) {
  const seg = x.lite ? 5 : 10;
  const step = tail / seg;
  x.g.lineCap = 'round';
  for (let i = 0; i < seg; i++) {
    const f = i / seg;
    const start = dir >= 0 ? angle - step * (i + 1) : angle + step * i;
    x.g.lineWidth = Math.max(0.8, stroke * (1 - f * 0.6));
    x.g.strokeStyle = css(color, op(alpha * (1 - f) * (1 - f)));
    x.g.beginPath(); x.g.arc(x.cx, x.cy, radius, start, start + step * 1.15); x.g.stroke();
  }
  x.g.lineCap = 'butt';
  dot(x, x.pt(radius, angle), stroke * 0.8, color, alpha);
}

function bolt(x, ang, r0, r1, color, stroke, seed, a) {
  const n = 6, nrm = ang + Math.PI / 2, g = x.g;
  g.beginPath();
  for (let i = 0; i <= n; i++) {
    const f = i / n, rad = r0 + (r1 - r0) * f;
    const off = i === 0 || i === n ? 0 : (h(seed * 31 + i) - 0.5) * (r1 - r0) * 0.5;
    const base = x.pt(rad, ang);
    const px = base[0] + Math.cos(nrm) * off, py = base[1] + Math.sin(nrm) * off;
    if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
  }
  g.lineJoin = 'round'; g.lineCap = 'round';
  g.lineWidth = Math.max(2, stroke * 3.2); g.strokeStyle = css(color, op(a * 0.35)); g.stroke();
  g.lineWidth = Math.max(0.9, stroke); g.strokeStyle = css(WHITE, op(a)); g.stroke();
  g.lineJoin = 'miter'; g.lineCap = 'butt';
}

function bolts(x, { count, r0, r1, color, stroke = 1.4 }) {
  for (let i = 0; i < count; i++) {
    const u = x.t * 12 + i * 4;
    const slot = Math.floor(u) % 12;
    if (h(slot * 11 + i * 7) < 0.5) continue;
    const a = Math.sin(frac(u) * Math.PI);
    bolt(x, h(slot * 5 + i * 13) * TAU, r0, r1, color, stroke, slot * 3 + i, a);
  }
}

function firework(x, { idx, off, colors, rays: nRays = 10 }) {
  const k = 3, u = x.t * k + off, p = frac(u), dur = 0.5;
  if (p > dur) return;
  const slot = Math.floor(u) % k, f = p / dur;
  const ease = 1 - Math.pow(1 - f, 3);
  const ang = h(idx * 17 + slot * 5 + 1) * TAU;
  const o = x.pt(x.at(0.55), ang);
  const reach = x.band * 0.45, fade = op(1 - f);
  if (f < 0.25) soft(x.g, o, reach * 0.6, WHITE, (1 - f / 0.25) * 0.8);
  const d = reach * ease, tailD = Math.max(0, d - reach * 0.4);
  const n = x.lite ? Math.max(5, nRays - 3) : nRays;
  const rot = h(idx + slot) * TAU;
  x.g.lineCap = 'round';
  for (let j = 0; j < n; j++) {
    const aj = (j / n) * TAU + rot, dx = Math.cos(aj), dy = Math.sin(aj);
    const color = colors[(j + idx) % colors.length];
    x.g.lineWidth = Math.max(1, x.r * 0.035); x.g.strokeStyle = css(color, fade);
    x.g.beginPath(); x.g.moveTo(o[0] + dx * tailD, o[1] + dy * tailD); x.g.lineTo(o[0] + dx * d, o[1] + dy * d); x.g.stroke();
    if (!x.lite) dot(x, [o[0] + dx * d, o[1] + dy * d], x.r * 0.03, color, fade);
  }
  x.g.lineCap = 'butt';
}

function shock(x, { k, off, color, stroke = 2 }) {
  const p = frac(x.t * k + off);
  ring(x, x.at(0.05 + 0.95 * p), stroke * (1 - p * 0.6), color, Math.pow(1 - p, 1.6) * 0.7);
}

function sweepRing(x, { radius, stroke, colors, rot }) {
  const gr = x.g.createConicGradient(rot, x.cx, x.cy);
  colors.forEach((c, i) => gr.addColorStop(colors.length === 1 ? 0 : i / (colors.length - 1), css(c)));
  x.g.lineWidth = Math.max(0.8, stroke); x.g.strokeStyle = gr;
  circle(x.g, x.cx, x.cy, radius); x.g.stroke();
}

// ── Camadas extras (tier 1 e 2) ─────────────────────────────────────────────
function extraTier1(x, rar) {
  const col = x.col;
  switch (rar) {
    case 0: twinkles(x, { count: x.n(3), fromF: 0.4, toF: 1.0, k: 3, size: x.r * 0.14, seed: 31 }); break;
    case 1: orbit(x, { count: x.n(4), radius: x.at(0.35), speed: 1, size: x.r * 0.04, wobble: 0.1, wk: 2, twinkle: 3 }); break;
    case 2: sweepRing(x, { radius: x.at(0.32), stroke: x.r * 0.03, colors: [wo(col[0], 0), wo(col[2], 0.55), wo(col[0], 0)], rot: x.spin(-1) }); break;
    case 3: twinkles(x, { count: x.n(4), fromF: 0.15, toF: 0.5, k: 4, size: x.r * 0.16, seed: 51 }); break;
    case 4: bolts(x, { count: 1, r0: x.at(0.15), r1: x.at(0.85), color: col[1], stroke: x.r * 0.03 }); break;
    case 5: shock(x, { k: 3, off: 0, color: col[0], stroke: x.r * 0.04 }); break;
    case 6: orbitStars(x, { count: x.n(3), radius: x.at(0.3), speed: -1, size: x.r * 0.08, points: 4 }); break;
    case 7: shock(x, { k: 3, off: 0.33, color: col[1], stroke: x.r * 0.04 }); break;
    case 8: sweepRing(x, { radius: x.at(0.68), stroke: x.r * 0.025, colors: [wo(col[1], 0), wo(col[2], 0.5), wo(col[1], 0)], rot: x.spin(2) }); break;
    case 9: orbitStars(x, { count: x.n(4), radius: x.at(0.32), speed: 2, size: x.r * 0.07, points: 5 }); break;
  }
}

function extraTier2(x, rar) {
  const col = x.col;
  switch (rar) {
    case 0: orbit(x, { count: x.n(3), radius: x.at(0.85), speed: -1, size: x.r * 0.04, wobble: 0.1, wk: 3, twinkle: 2, alpha: 0.7 }); break;
    case 1: twinkles(x, { count: x.n(4), fromF: 0.2, toF: 0.6, k: 3, size: x.r * 0.15, seed: 42 }); break;
    case 2: bolts(x, { count: 1, r0: x.at(0.2), r1: x.at(0.9), color: col[2], stroke: x.r * 0.025 }); break;
    case 3: sweepRing(x, { radius: x.at(0.85), stroke: x.r * 0.02, colors: [wo(col[1], 0), wo(col[0], 0.5), wo(col[1], 0)], rot: x.spin(-2) }); break;
    case 4: outflow(x, { count: x.n(8), from: x.at(0.2), to: x.at(0.95), k: 3, size: x.r * 0.04, lift: 0.2, seed: 53 }); break;
    case 5: orbitStars(x, { count: x.n(3), radius: x.at(0.8), speed: 1, size: x.r * 0.07, points: 4 }); break;
    case 6: firework(x, { idx: 5, off: 0.75, colors: col, rays: 8 }); break;
    case 7: firework(x, { idx: 6, off: 0.9, colors: rainbow(x.t, 1, 5) }); break;
    case 8: bolts(x, { count: 1, r0: x.at(0.25), r1: x.at(1.0), color: col[0], stroke: x.r * 0.03 }); break;
    case 9: firework(x, { idx: 7, off: 0.1, colors: rainbow(1 - x.t, 1, 6), rays: 12 }); break;
  }
}

// ── As 10 composições por raridade ──────────────────────────────────────────
const FAMILIES = [
  // 1 — COMUM
  (x) => {
    const col = x.col;
    halo(x, col[1], 0.30 + 0.12 * x.wave(2));
    ring(x, x.at(0.10), x.r * 0.045, col[0], 0.35 + 0.25 * x.wave(3));
    orbit(x, { count: x.n(6), radius: x.at(0.55), speed: 1, size: x.r * 0.05, wobble: 0.15, wk: 2, twinkle: 2, alpha: 0.85 });
    twinkles(x, { count: x.n(3), fromF: 0.3, toF: 0.9, k: 2, size: x.r * 0.14 });
  },
  // 2 — INCOMUM
  (x) => {
    const col = x.col;
    halo(x, col[0], 0.38 + 0.12 * x.wave(2));
    ring(x, x.at(0.08), x.r * 0.04, col[1], 0.4);
    const ks = [2, -1, 3];
    for (let i = 0; i < 3; i++) {
      comet(x, { radius: x.at(0.22 + 0.28 * i), angle: x.spin(ks[i]) + (i * TAU) / 3, tail: 1.3 + 0.2 * i,
        color: col[i], stroke: x.r * (0.07 - 0.01 * i), dir: ks[i] < 0 ? -1 : 1 });
    }
    orbit(x, { count: x.n(7), radius: x.at(0.75), speed: -1, size: x.r * 0.045, wobble: 0.12, wk: 3, twinkle: 3 });
    twinkles(x, { count: x.n(3), fromF: 0.3, toF: 0.95, k: 2, size: x.r * 0.15, seed: 4 });
  },
  // 3 — RARO
  (x) => {
    const col = x.col;
    halo(x, col[0], 0.42 + 0.10 * x.wave(2));
    rays(x, { count: x.n(12), rot: x.spin(1), inner: x.at(0.04), outer: x.at(1), color: col[1], halfW: 0.07, alpha: 0.6, flicker: 0.35, k: 3 });
    ring(x, x.at(0.07), x.r * 0.05, col[0], 0.5 + 0.3 * x.wave(2));
    orbit(x, { count: x.n(10), radius: x.at(0.55), speed: 1, size: x.r * 0.06, wobble: 0.3, wk: 3, twinkle: 3 });
    twinkles(x, { count: x.n(4), fromF: 0.35, toF: 0.95, k: 3, size: x.r * 0.16, seed: 9 });
  },
  // 4 — ESPECIAL
  (x) => {
    const col = x.col;
    halo(x, col[0], 0.5 + 0.12 * x.wave(2));
    rays(x, { count: x.n(16), rot: x.spin(1), inner: x.at(0.03), outer: x.at(1), color: col[0], halfW: 0.06, alpha: 0.75, flicker: 0.4, k: 3 });
    rays(x, { count: x.n(8), rot: -x.spin(2), inner: x.at(0.03), outer: x.at(0.75), color: col[2], halfW: 0.09, alpha: 0.55, flicker: 0.3, k: 2 });
    ring(x, x.at(0.06), x.r * 0.06, col[1], 0.55 + 0.3 * x.wave(2));
    orbit(x, { count: x.n(6), radius: x.at(0.6), speed: -1, size: x.r * 0.055, wobble: 0.2, wk: 2, twinkle: 2 });
    twinkles(x, { count: x.n(6), fromF: 0.3, toF: 0.98, k: 3, size: x.r * 0.2, seed: 2 });
  },
  // 5 — ÉPICO
  (x) => {
    const col = x.col;
    halo(x, col[0], 0.55 + 0.10 * x.wave(3));
    flames(x, { count: x.n(14), baseR: x.r * 0.96, height: x.band * 0.95, a: col[0], b: col[1], alpha: 0.85, k: 3 });
    flames(x, { count: x.n(14), baseR: x.r * 0.96, height: x.band * 0.6, a: col[2], b: col[0], alpha: 0.9, k: 2, rot: TAU / 28 });
    outflow(x, { count: x.n(14), from: x.at(0.1), to: x.at(1), k: 2, size: x.r * 0.055, lift: 0.35, seed: 3 });
    ring(x, x.at(0.03), x.r * 0.06, col[2], 0.6 + 0.3 * x.wave(3));
  },
  // 6 — HEROICO
  (x) => {
    const col = x.col;
    halo(x, col[1], 0.55 + 0.10 * x.wave(2));
    ring(x, x.at(0.06), x.r * 0.05, col[0], 0.6);
    ring(x, x.at(0.5), x.r * 0.02, col[1], 0.3 + 0.2 * x.wave(2));
    for (let i = 0; i < 3; i++) {
      comet(x, { radius: x.at(0.2), angle: x.spin(2) + (i * TAU) / 3, tail: 1.1, color: col[0], stroke: x.r * 0.07 });
      comet(x, { radius: x.at(0.62), angle: x.spin(-2) + (i * TAU) / 3, tail: 1.1, color: col[1], stroke: x.r * 0.06, dir: -1 });
    }
    bolts(x, { count: 3, r0: x.at(0.08), r1: x.at(1), color: col[1], stroke: x.r * 0.03 });
    orbit(x, { count: x.n(6), radius: x.at(0.4), speed: 1, size: x.r * 0.05, wobble: 0.1, wk: 2, twinkle: 2 });
    twinkles(x, { count: x.n(5), fromF: 0.3, toF: 0.98, k: 3, size: x.r * 0.18, seed: 5 });
  },
  // 7 — LENDÁRIO
  (x) => {
    const col = x.col;
    halo(x, col[0], 0.6 + 0.10 * x.wave(2));
    sweepRing(x, { radius: x.at(0.22), stroke: x.band * 0.42, rot: x.spin(1),
      colors: [wo(col[0], 0), wo(col[2], 0.55), wo(col[0], 0.75), wo(col[1], 0.55), wo(col[0], 0)] });
    sweepRing(x, { radius: x.at(0.58), stroke: x.band * 0.2, rot: x.spin(-2),
      colors: [wo(col[1], 0), wo(col[2], 0.7), wo(col[0], 0.6), wo(col[1], 0)] });
    rays(x, { count: x.n(20), rot: x.spin(1), inner: x.at(0.05), outer: x.at(1), color: col[2], halfW: 0.035, alpha: 0.55, flicker: 0.5, k: 4 });
    orbitStars(x, { count: x.n(6), radius: x.at(0.62), speed: 1, size: x.r * 0.11 });
    firework(x, { idx: 1, off: 0, colors: col });
    firework(x, { idx: 2, off: 0.5, colors: col });
    twinkles(x, { count: x.n(6), fromF: 0.3, toF: 1, k: 2, size: x.r * 0.2, seed: 7 });
    ring(x, x.at(0.03), x.r * 0.05, col[2], 0.6 + 0.3 * x.wave(2));
  },
  // 8 — MÍTICO
  (x) => {
    const col = x.col;
    halo(x, hsv(x.t * 360, 0.7, 1), 0.5 + 0.10 * x.wave(3));
    rays(x, { count: x.n(18), rot: -x.spin(1), inner: x.at(0.04), outer: x.at(1), color: col[0], halfW: 0.05, alpha: 0.6, flicker: 0.4, k: 3 });
    rays(x, { count: x.n(9), rot: x.spin(2), inner: x.at(0.04), outer: x.at(0.8), color: col[1], halfW: 0.08, alpha: 0.5, k: 2 });
    sweepRing(x, { radius: x.at(0.13), stroke: x.r * 0.16, colors: rainbow(x.t, 0.95), rot: x.spin(2) });
    sweepRing(x, { radius: x.at(0.55), stroke: x.r * 0.05, colors: rainbow(1 - x.t, 0.7), rot: x.spin(-3) });
    orbitStars(x, { count: x.n(8), radius: x.at(0.78), speed: -1, size: x.r * 0.1, points: 4, rainbow: true });
    const rb = rainbow(x.t, 1, 6);
    firework(x, { idx: 1, off: 0, colors: rb });
    firework(x, { idx: 2, off: 0.33, colors: rb });
    firework(x, { idx: 3, off: 0.66, colors: rb });
    twinkles(x, { count: x.n(7), fromF: 0.3, toF: 1, k: 3, size: x.r * 0.2, seed: 12 });
  },
  // 9 — SUPREMO
  (x) => {
    const col = x.col;
    halo(x, col[1], 0.65 + 0.15 * x.wave(4));
    shock(x, { k: 2, off: 0, color: col[1], stroke: x.r * 0.06 });
    shock(x, { k: 2, off: 0.5, color: col[2], stroke: x.r * 0.05 });
    rays(x, { count: x.n(14), rot: x.spin(1), inner: x.at(0.05), outer: x.at(1), color: col[2], halfW: 0.04, alpha: 0.45, flicker: 0.4, k: 3 });
    flames(x, { count: x.n(18), baseR: x.r * 0.96, height: x.band * 1.0, a: col[1], b: col[0], alpha: 0.9, k: 4 });
    flames(x, { count: x.n(18), baseR: x.r * 0.96, height: x.band * 0.72, a: col[2], b: col[1], alpha: 0.9, k: 3, rot: TAU / 36 });
    flames(x, { count: x.n(18), baseR: x.r * 0.96, height: x.band * 0.42, a: hex('#FFF3C4'), b: col[2], alpha: 0.95, k: 5 });
    outflow(x, { count: x.n(18), from: x.at(0.1), to: x.at(1), k: 3, size: x.r * 0.05, lift: 0.4, seed: 11 });
    bolts(x, { count: 2, r0: x.at(0.08), r1: x.at(1), color: col[2], stroke: x.r * 0.035 });
    ring(x, x.at(0.03), x.r * 0.06, col[2], 0.7);
  },
  // 10 — ELITE
  (x) => {
    const col = x.col;
    halo(x, col[1], 0.75 + 0.15 * x.wave(3));
    rays(x, { count: x.n(24), rot: x.spin(1), inner: x.at(0.03), outer: x.at(1), color: col[1], halfW: 0.045, alpha: 0.85, flicker: 0.4, k: 4 });
    rays(x, { count: x.n(12), rot: -x.spin(2), inner: x.at(0.03), outer: x.at(0.8), color: col[0], halfW: 0.08, alpha: 0.65, flicker: 0.3, k: 2 });
    shock(x, { k: 2, off: 0, color: col[0], stroke: x.r * 0.05 });
    shock(x, { k: 2, off: 0.5, color: col[1], stroke: x.r * 0.04 });
    flames(x, { count: x.n(20), baseR: x.r * 0.96, height: x.band * 0.42, a: col[2], b: col[1], alpha: 0.85, k: 3 });
    sweepRing(x, { radius: x.at(0.12), stroke: x.r * 0.12, colors: rainbow(x.t, 1), rot: x.spin(3) });
    bolts(x, { count: 3, r0: x.at(0.15), r1: x.at(1), color: col[0], stroke: x.r * 0.035 });
    const rb = rainbow(x.t, 1, 6);
    firework(x, { idx: 1, off: 0, colors: rb });
    firework(x, { idx: 2, off: 0.25, colors: rb });
    firework(x, { idx: 3, off: 0.5, colors: rb });
    firework(x, { idx: 4, off: 0.75, colors: rb });
    orbit(x, { count: x.n(14), radius: x.at(0.55), speed: 1, size: x.r * 0.055, wobble: 0.12, wk: 3, twinkle: 3, colors: rb });
    twinkles(x, { count: x.n(8), fromF: 0.3, toF: 1, k: 3, size: x.r * 0.22, seed: 3 });
    ring(x, x.at(0.04), x.r * 0.07, col[0], 0.8);
  },
];

/** Desenha um quadro da aura. `size` = lado total do canvas (CSS px); t = 0..1. */
export function paintAura(g, { size, avatarSize, level, t }) {
  const spec = specFor(level);
  const lite = avatarSize < 48;
  const x = new Ctx(g, size, avatarSize, t, spec.colors, lite);
  if (x.mr <= x.r + 1) return;
  const rar = rarityIndex(level);
  FAMILIES[rar](x);
  if (spec.tier >= 1) extraTier1(x, rar);
  if (spec.tier >= 2) extraTier2(x, rar);
}

// ── Gerenciador de animação (um único loop para todas as auras da página) ───
const registry = new Set();
let rafId = 0;
const reduceMotion = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
const io = typeof IntersectionObserver === 'function'
  ? new IntersectionObserver((entries) => { for (const e of entries) e.target.__auraVisible = e.isIntersecting; }) : null;

function drawOne(canvas, t) {
  const g = canvas.getContext('2d');
  const { size, avatarSize, level, dpr } = canvas.__aura;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, size, size);
  paintAura(g, { size, avatarSize, level, t });
}

function loop(now) {
  rafId = 0;
  const t = (now % CYCLE_MS) / CYCLE_MS;
  for (const c of [...registry]) {
    if (!c.isConnected) { registry.delete(c); io?.unobserve(c); continue; }
    if (c.__auraVisible !== false) drawOne(c, t);
  }
  if (registry.size && !document.hidden && !reduceMotion.matches) rafId = requestAnimationFrame(loop);
}
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (!document.hidden && registry.size && !rafId && !reduceMotion.matches) rafId = requestAnimationFrame(loop); });

/** Liga todas as `canvas[data-aura]` dentro de `root`. */
export function activateAuras(root = document) {
  root.querySelectorAll('canvas[data-aura]').forEach((canvas) => {
    if (canvas.__aura) return;
    const level = Number(canvas.dataset.level) || 1;
    const avatarSize = Number(canvas.dataset.avatar) || 40;
    const size = avatarSize * (1 + 2 * auraExtent(level, avatarSize));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(size * dpr); canvas.height = Math.round(size * dpr);
    canvas.style.width = `${size}px`; canvas.style.height = `${size}px`;
    canvas.__aura = { size, avatarSize, level, dpr };
    registry.add(canvas); io?.observe(canvas);
    drawOne(canvas, 0.3); // quadro estático imediato (também usado com movimento reduzido)
  });
  if (!reduceMotion.matches && registry.size && !rafId) rafId = requestAnimationFrame(loop);
}