// Arte dos pets do portal — desenho SIMPLIFICADO em Canvas 2D, no espírito
// do app (lib/widgets/pet_art_kit.dart + pet_creatures_*.dart + pet_painters.dart).
// Os CustomPainters do app têm milhares de linhas; aqui cada espécie tem um
// desenho próprio e reconhecível (silhueta + traços da espécie) no mesmo
// espaço normalizado [-1, 1] do app, usando primary/secondary/accent do pet.
// ES module, sem dependências, sem imagens externas, sem DOM, sem
// requestAnimationFrame (a página decide se anima: passe opts.time 0..1).

const TAU = Math.PI * 2;
const WHITE = [255, 255, 255, 1];
const EYE_DARK = [18, 12, 24, 1]; // fundo do olho de mascote
const DIM_BASE = [21, 25, 35, 1]; // 0xFF151923 — base do modo bloqueado
const FALLBACK = ['#8A8F98', '#C7CCD4', '#FF8A3D']; // pet desconhecido/sem cor

// ── Cores: [r, g, b, a] (mesmo estilo de public/portal/js/aura.js) ─────────
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), 1];
const isHex = (h) => typeof h === 'string' && /^#[0-9a-fA-F]{6}$/.test(h);
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, 1];
const dark = (c, t = 0.5) => mix(c, [11, 7, 18, 1], t);
const light = (c, t = 0.5) => mix(c, WHITE, t);
const op = (a) => Math.min(1, Math.max(0, a));
const css = (c, a = c[3]) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${op(a)})`;

/** Cores do pet como [r,g,b,a]; pet inválido usa o fallback cinza/laranja. */
function colorsOf(pet) {
  if (!pet || typeof pet !== 'object') return FALLBACK.map(hex);
  return [pet.primary, pet.secondary, pet.accent].map((h, i) => (isHex(h) ? hex(h) : hex(FALLBACK[i])));
}

// ── Pincel no espaço normalizado [-1, 1] (como o PetPainter do app) ─────────
class Painter {
  constructor(g, size, pet, t, dimmed) {
    this.g = g;
    this.t = t;
    this.dimmed = dimmed;
    const [pri, sec, acc] = colorsOf(pet);
    this.pri = pri; this.sec = sec; this.acc = acc;
    this.ow = 0.03; // espessura do contorno no espaço normalizado
  }

  /** Cor no modo bloqueado: tons escuros e apagados (igual a PetKit.m). */
  m(c) { return this.dimmed ? mix(c, DIM_BASE, 0.8) : c; }
  hc() { return mix(this.pri, this.acc, 0.5); } // cor do halo luminoso
  wave(f, ph = 0) { return Math.sin(TAU * (this.t * f + ph)); }

  vgrad(x, y0, y1, top, bot, a = 1) {
    const gr = this.g.createLinearGradient(x, y0, x, y1);
    gr.addColorStop(0, css(this.m(top), a));
    gr.addColorStop(1, css(this.m(bot), a));
    return gr;
  }
  rgrad(x, y, r, c, a) {
    const gr = this.g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, css(this.m(c), a));
    gr.addColorStop(1, css(this.m(c), 0));
    return gr;
  }

  // ── formas ──

  /** Elipse com degradê vertical, contorno e (opcional) halo e gloss. */
  oval(x, y, rx, ry, top, bot, { line = true, glow = false, gloss = false } = {}) {
    const g = this.g;
    g.beginPath();
    g.save(); g.translate(x, y); g.scale(rx, ry); g.arc(0, 0, 1, 0, TAU); g.restore();
    if (glow && !this.dimmed) this.haloPath();
    g.fillStyle = this.vgrad(x, y - ry, y + ry, top, bot);
    g.fill();
    if (gloss && !this.dimmed) {
      g.beginPath();
      g.save(); g.translate(x - rx * 0.3, y - ry * 0.45); g.scale(rx * 0.28, ry * 0.16); g.arc(0, 0, 1, 0, TAU); g.restore();
      g.fillStyle = css(WHITE, 0.16); g.fill();
    }
    if (line) this.outline(dark(mix(bot, top, 0.3), 0.62));
  }
  flatOval(x, y, rx, ry, color, { line = false, a = 1 } = {}) {
    const g = this.g;
    g.beginPath();
    g.save(); g.translate(x, y); g.scale(rx, ry); g.arc(0, 0, 1, 0, TAU); g.restore();
    g.fillStyle = css(this.m(color), a); g.fill();
    if (line) this.outline(dark(color, 0.6));
  }
  circle(x, y, r, color, a = 1) { this.flatOval(x, y, r, r, color, { a }); }

  haloPath() {
    const g = this.g, c = this.hc();
    g.lineJoin = 'round';
    g.lineWidth = this.ow * 7; g.strokeStyle = css(c, 0.10); g.stroke();
    g.lineWidth = this.ow * 3.4; g.strokeStyle = css(c, 0.22); g.stroke();
  }
  outline(color, lw = 1) {
    const g = this.g;
    g.lineJoin = 'round'; g.lineCap = 'round';
    g.lineWidth = this.ow * lw; g.strokeStyle = css(this.m(color)); g.stroke();
  }

  /** Caminho suave (médios quadráticos) por todos os pontos. */
  trace(pts, closed = true) {
    const g = this.g;
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    const n = pts.length;
    const last = closed ? n : n - 1;
    for (let i = 0; i < last; i++) {
      const p = pts[i], q = pts[(i + 1) % n];
      g.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
    }
    if (closed) g.closePath();
  }
  spline(pts, closed = true) { this.trace(pts, closed); }

  /** Triângulo de laterais curvas (orelhas, chifres, barbatanas). */
  tri(ax, ay, bx, by, tx, ty, top, bot, { bulge = 0.12, line = true } = {}) {
    const g = this.g;
    const cross = (tx - ax) * (by - ty) - (ty - ay) * (bx - tx);
    const sign = cross >= 0 ? 1 : -1;
    const ctrl = (px, py, qx, qy) => {
      const dx = qx - px, dy = qy - py, len = Math.hypot(dx, dy) || 1;
      const nx = (dy / len) * sign, ny = (-dx / len) * sign;
      return [(px + qx) / 2 + nx * len * bulge, (py + qy) / 2 + ny * len * bulge];
    };
    const c1 = ctrl(ax, ay, tx, ty), c2 = ctrl(tx, ty, bx, by);
    g.beginPath();
    g.moveTo(ax, ay);
    g.quadraticCurveTo(c1[0], c1[1], tx, ty);
    g.quadraticCurveTo(c2[0], c2[1], bx, by);
    g.closePath();
    const y0 = Math.min(ay, by, ty), y1 = Math.max(ay, by, ty);
    g.fillStyle = this.vgrad((ax + bx + tx) / 3, y0, y1, top, bot);
    g.fill();
    if (line) this.outline(dark(mix(bot, top, 0.3), 0.62));
  }

  /** Pena / folha / pétala: pontiaguda nas duas extremidades. */
  feather(bx, by, tx, ty, w, top, bot, { line = true } = {}) {
    const g = this.g;
    const dx = tx - bx, dy = ty - by, len = Math.hypot(dx, dy) || 1;
    const nx = (-dy / len) * w, ny = (dx / len) * w;
    const mx = (bx + tx) / 2, my = (by + ty) / 2;
    g.beginPath();
    g.moveTo(bx, by);
    g.quadraticCurveTo(mx + nx, my + ny, tx, ty);
    g.quadraticCurveTo(mx - nx, my - ny, bx, by);
    g.closePath();
    g.fillStyle = this.vgrad(bx, Math.min(by, ty), Math.max(by, ty), top, bot);
    g.fill();
    if (line) this.outline(dark(mix(bot, top, 0.3), 0.62), 0.8);
  }

  /** Tubo de largura variável ao longo de uma linha central (caudas, tentáculos…). */
  tube(centers, widths, top, bot, { line = true, glow = false } = {}) {
    const n = centers.length, left = [], right = [];
    for (let i = 0; i < n; i++) {
      const a = centers[Math.max(i - 1, 0)], b = centers[Math.min(i + 1, n - 1)];
      let dx = b[0] - a[0], dy = b[1] - a[1];
      const len = Math.hypot(dx, dy) || 1;
      dx /= len; dy /= len;
      const nx = -dy * widths[i] / 2, ny = dx * widths[i] / 2;
      left.push([centers[i][0] + nx, centers[i][1] + ny]);
      right.push([centers[i][0] - nx, centers[i][1] - ny]);
    }
    this.trace([...left, ...right.reverse()]);
    if (glow && !this.dimmed) this.haloPath();
    const ys = centers.map((c) => c[1]);
    this.g.fillStyle = this.vgrad(centers[0][0], Math.min(...ys), Math.max(...ys), top, bot);
    this.g.fill();
    if (line) this.outline(dark(mix(bot, top, 0.3), 0.62));
  }

  star(x, y, outer, inner, points, rot, top, bot, { line = true } = {}) {
    const g = this.g;
    g.beginPath();
    for (let i = 0; i < points * 2; i++) {
      const r = i % 2 === 0 ? outer : inner;
      const a = (i / (points * 2)) * TAU + rot - Math.PI / 2;
      const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
      if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
    }
    g.closePath();
    g.fillStyle = this.vgrad(x, y - outer, y + outer, top, bot);
    g.fill();
    if (line) this.outline(dark(mix(bot, top, 0.3), 0.62), 0.7);
  }

  /** Chama com a ponta para cima (use flip para baixo); balança com `t`. */
  flame(bx, by, h, w, cBot, cTop, { ph = 0, lean = 0, alpha = 1, flip = false } = {}) {
    const g = this.g;
    const sway = this.wave(2, ph) * w * 0.55 + lean * h;
    g.save();
    g.translate(bx, by);
    if (flip) g.scale(1, -1);
    g.beginPath();
    g.moveTo(-w, 0);
    g.bezierCurveTo(-w * 1.15, -h * 0.5, sway * 0.3 - w * 0.25, -h * 0.72, sway, -h);
    g.bezierCurveTo(sway * 0.3 + w * 0.25, -h * 0.72, w * 1.15, -h * 0.5, w, 0);
    g.quadraticCurveTo(0, w * 0.7, -w, 0);
    g.closePath();
    const gr = g.createLinearGradient(0, 0, 0, -h);
    gr.addColorStop(0, css(this.m(cBot), alpha));
    gr.addColorStop(1, css(this.m(cTop), alpha * 0.85));
    g.fillStyle = gr; g.fill();
    if (!this.dimmed) {
      g.beginPath();
      g.moveTo(-w * 0.52, 0);
      g.bezierCurveTo(-w * 0.6, -h * 0.3, sway * 0.15 - w * 0.13, -h * 0.43, sway * 0.6, -h * 0.6);
      g.bezierCurveTo(sway * 0.15 + w * 0.13, -h * 0.43, w * 0.6, -h * 0.3, w * 0.52, 0);
      g.quadraticCurveTo(0, w * 0.35, -w * 0.52, 0);
      g.closePath();
      g.fillStyle = css(WHITE, alpha * 0.85); g.fill();
    }
    g.restore();
  }

  // ── brilho ──

  soft(x, y, r, color, a) {
    if (a <= 0.01 || r <= 0) return;
    const g = this.g;
    g.fillStyle = this.rgrad(x, y, r, color, a);
    g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  }
  dot(x, y, r, color, a = 1) {
    if (a < 0.02 || r <= 0) return;
    const g = this.g;
    if (!this.dimmed) this.soft(x, y, r * 2.6, color, a * 0.5);
    g.fillStyle = css(this.m(color), a);
    g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    g.fillStyle = css(WHITE, a * 0.85);
    g.beginPath(); g.arc(x, y, r * 0.5, 0, TAU); g.fill();
  }
  sparkle(x, y, s, color, a = 1) {
    if (a < 0.03 || s <= 0) return;
    const g = this.g;
    if (!this.dimmed) this.soft(x, y, s * 1.2, color, a * 0.55);
    g.beginPath();
    g.moveTo(x, y - s);
    g.quadraticCurveTo(x, y, x + s, y);
    g.quadraticCurveTo(x, y, x, y + s);
    g.quadraticCurveTo(x, y, x - s, y);
    g.quadraticCurveTo(x, y, x, y - s);
    g.closePath();
    g.fillStyle = css(WHITE, this.dimmed ? a * 0.3 : a); g.fill();
  }
  ring(r, color, a, lw = 0.8) {
    const g = this.g;
    g.lineWidth = this.ow * lw; g.strokeStyle = css(this.m(color), a);
    g.beginPath(); g.arc(0, 0, r, 0, TAU); g.stroke();
  }
  arcRing(r, a0, len, color, a, lw = 1.7) {
    const g = this.g;
    g.lineCap = 'round';
    g.lineWidth = this.ow * lw; g.strokeStyle = css(this.m(color), a);
    g.beginPath(); g.arc(0, 0, r, a0, a0 + len); g.stroke();
    g.lineCap = 'butt';
  }

  // ── traços / rosto ──

  strokePath(pts, color, width, { a = 1, closed = false } = {}) {
    const g = this.g;
    this.trace(pts, closed);
    g.lineJoin = 'round'; g.lineCap = 'round';
    g.lineWidth = width; g.strokeStyle = css(this.m(color), a); g.stroke();
  }
  eye(x, y, r, iris, { slit = false, glowy = false } = {}) {
    const g = this.g;
    if (glowy && !this.dimmed) this.soft(x, y, r * 2.6, iris, 0.45);
    g.fillStyle = css(this.m(EYE_DARK));
    g.beginPath(); g.save(); g.translate(x, y); g.scale(r * 0.9, r); g.arc(0, 0, 1, 0, TAU); g.restore(); g.fill();
    const irx = r * 0.7, iry = r * 0.77;
    g.fillStyle = this.vgrad(x, y - iry, y + iry, dark(iris, 0.35), light(iris, 0.3));
    g.beginPath(); g.save(); g.translate(x, y); g.scale(irx, iry); g.arc(0, 0, 1, 0, TAU); g.restore(); g.fill();
    g.fillStyle = css(this.m(EYE_DARK));
    g.beginPath(); g.save(); g.translate(x, y); g.scale(irx * (slit ? 0.22 : 0.46), iry * (slit ? 0.92 : 0.52)); g.arc(0, 0, 1, 0, TAU); g.restore(); g.fill();
    g.fillStyle = css(WHITE, this.dimmed ? 0.25 : 0.95);
    g.beginPath(); g.arc(x - r * 0.28, y - r * 0.32, r * 0.26, 0, TAU); g.fill();
  }
  nose(x, y, w, color = [42, 20, 32, 1]) {
    const g = this.g;
    g.beginPath();
    g.moveTo(x - w, y - w * 0.45);
    g.quadraticCurveTo(x, y - w * 0.8, x + w, y - w * 0.45);
    g.quadraticCurveTo(x + w * 0.7, y + w * 0.5, x, y + w * 0.8);
    g.quadraticCurveTo(x - w * 0.7, y + w * 0.5, x - w, y - w * 0.45);
    g.closePath();
    g.fillStyle = css(this.m(color)); g.fill();
    if (!this.dimmed) {
      g.fillStyle = css(WHITE, 0.65);
      g.beginPath(); g.arc(x - w * 0.3, y - w * 0.25, w * 0.2, 0, TAU); g.fill();
    }
  }
  mouth(x, y, w, color = [42, 20, 32, 1]) {
    this.strokePath([[x, y], [x - w * 0.25, y + w * 0.55], [x - w, y + w * 0.25]], color, this.ow * 0.9, { closed: false });
    this.strokePath([[x, y], [x + w * 0.25, y + w * 0.55], [x + w, y + w * 0.25]], color, this.ow * 0.9, { closed: false });
  }
  brow(x, y, len, tilt, color = [27, 16, 32, 1]) {
    if (this.dimmed) return;
    const d = [len / 2, (len / 2) * tilt];
    this.strokePath([[x - d[0], y - d[1]], [x + d[0], y + d[1]]], color, 0.03);
  }
  blush(x, y, r, color = [255, 138, 181, 1]) {
    if (this.dimmed) return;
    this.flatOval(x, y, r * 1.1, r * 0.7, color, { a: 0.38 });
  }
  whiskers(x, y, len, color = [255, 255, 255, 1]) {
    if (this.dimmed) return;
    for (const s of [-1, 1]) {
      for (let i = -1; i <= 1; i++) {
        this.strokePath(
          [[x + s * len * 0.12, y + i * 0.02], [x + s * len * 0.6, y + i * 0.06], [x + s * len, y + i * 0.11]],
          color, this.ow * 0.45, { a: 0.75 });
      }
    }
  }
  paws(y, dx, top, bot, rx = 0.12, ry = 0.08) {
    for (const s of [-1, 1]) this.oval(s * dx, y, rx, ry, top, bot);
  }
  both(fn) {
    const g = this.g;
    fn();
    g.save(); g.scale(-1, 1); fn(); g.restore();
  }
  rot(cx, cy, ang, fn) {
    const g = this.g;
    g.save(); g.translate(cx, cy); g.rotate(ang); g.translate(-cx, -cy); fn(); g.restore();
  }
  featherFan(rx, ry, a0, a1, n, len0, len1, w, top, bot, { glow = false } = {}) {
    for (let i = 0; i < n; i++) {
      const f = n === 1 ? 0 : i / (n - 1);
      const a = a0 + (a1 - a0) * f;
      const len = len0 + (len1 - len0) * f;
      this.feather(rx, ry, rx + Math.cos(a) * len, ry + Math.sin(a) * len, w, top, bot, { line: true });
      if (glow && i === Math.floor(n / 2) && !this.dimmed) {
        // halo leve na pena central — o traço já foi desenhado; só o brilho fica
        this.soft(rx + Math.cos(a) * len * 0.6, ry + Math.sin(a) * len * 0.6, 0.12, top, 0.25);
      }
    }
  }
  stripe(ax, ay, bx, by, w, color) { this.feather(ax, ay, bx, by, w, color, color, { line: false }); }

  // ── molduras compartilhadas ──

  /** Corpo sentado em forma de pera + barriga + patinhas (maioria dos terrestres). */
  sitting(top, bot, belly, pawTop, pawBot) {
    this.oval(0, 0.47, 0.34, 0.35, top, bot, { glow: true, gloss: true });
    if (belly) this.flatOval(0, 0.50, 0.16, 0.27, belly);
    this.paws(0.78, 0.13, pawTop, pawBot);
  }
  /** Cabeça de mascote + rosto padrão (olhos, nariz, boca). */
  headFace(top, bot, { iris, slit = false, glowy = false, noseW = 0.05, noseY = 0.07, mouthY = 0.11, eyeY = -0.13, eyeDX = 0.17, eyeR = 0.085, hx = 0, hy = -0.14, hrx = 0.43, hry = 0.35 } = {}) {
    this.oval(hx, hy, hrx, hry, top, bot, { glow: true, gloss: true });
    this.eye(-eyeDX, eyeY, eyeR, iris, { slit, glowy });
    this.eye(eyeDX, eyeY, eyeR, iris, { slit, glowy });
    this.nose(0, noseY, noseW);
    this.mouth(0, mouthY, 0.08);
  }
}

// ── Fundo: brilho radial + anel + sombra (igual à aura do PetPainter) ──────
function background(p) {
  const pulse = 0.9 + 0.1 * p.wave(1);
  p.flatOval(0, 0.86, 0.50, 0.10, p.pri, { a: p.dimmed ? 0.05 : 0.16 });
  p.flatOval(0, 0.86, 0.40, 0.06, [0, 0, 0, 1], { a: p.dimmed ? 0.12 : 0.22 });
  if (p.dimmed) { p.soft(0, 0, 0.95, p.pri, 0.10); return; }
  p.soft(0, 0, 0.98, p.pri, 0.34 * pulse);
  p.soft(0, 0.12, 0.70, p.acc, 0.16);
  p.ring(0.88, p.pri, 0.32);
  p.arcRing(0.88, TAU * p.t, 1.1, p.acc, 0.75);
  p.arcRing(0.88, TAU * p.t + Math.PI, 0.7, p.sec, 0.6);
}

function frontSparkles(p) {
  if (p.dimmed) return;
  const a = (ph) => Math.max(0, Math.sin(TAU * (p.t * 2 + ph)));
  p.sparkle(-0.74, -0.50, 0.045, p.sec, a(0.1));
  p.sparkle(0.76, -0.22, 0.04, p.acc, a(0.45));
  p.sparkle(-0.64, 0.50, 0.035, WHITE, a(0.75));
}

// ── As 30 espécies ─────────────────────────────────────────────────────────
const RAINBOW = ['#FF6E9C', '#FFB74D', '#FFEE58', '#69F0AE', '#4FC3F7', '#B388FF'].map(hex);
const GOLD = [255, 213, 79, 1];
const CREAM = [255, 248, 240, 1];

const DRAW = {
  fox(p) {
    const orange = p.pri, deep = dark(orange, 0.28), cream = light(p.sec, 0.62), brown = [74, 35, 21, 1];
    p.tube([[0.16, 0.68], [0.44, 0.72], [0.68, 0.54], [0.80, 0.24], [0.74, -0.08]], [0.22, 0.24, 0.22, 0.18, 0.14], light(orange, 0.08), deep, { glow: true });
    p.flatOval(0.74, -0.06, 0.13, 0.15, cream);
    p.sitting(light(orange, 0.05), deep, cream, brown, dark(brown, 0.3));
    p.both(() => {
      p.tri(0.44, -0.20, 0.10, -0.50, 0.42, -0.88, brown, orange, { glow: false });
      p.tri(0.36, -0.27, 0.18, -0.44, 0.39, -0.74, cream, mix(cream, orange, 0.5), { line: false });
    });
    p.flatOval(-0.27, 0.07, 0.23, 0.15, cream);
    p.flatOval(0.27, 0.07, 0.23, 0.15, cream);
    p.headFace(light(orange, 0.12), orange, { iris: [255, 179, 0, 1] });
    p.sparkle(0, -0.31, 0.05, p.sec, 0.95);
  },

  owl(p) {
    const fur = p.pri, deep = dark(fur, 0.42), belly = light(p.sec, 0.5), beak = [255, 179, 0, 1], moonC = [255, 245, 157, 1];
    // lua crescente no canto superior esquerdo
    p.g.beginPath();
    p.g.arc(-0.66, -0.58, 0.12, 0, TAU);
    p.g.arc(-0.61, -0.62, 0.11, 0, TAU);
    p.g.fillStyle = css(p.m(moonC)); p.g.fill('evenodd');
    p.oval(0, 0.24, 0.42, 0.50, light(fur, 0.08), deep, { glow: true, gloss: true });
    p.flatOval(0, 0.36, 0.26, 0.36, belly);
    for (let row = 0; row < 3; row++) {
      for (let i = -1; i <= 1; i++) {
        const x = i * 0.16 + (row % 2 ? 0.08 : 0);
        const y = 0.16 + row * 0.12;
        p.strokePath([[x - 0.06, y], [x, y + 0.06], [x + 0.06, y]], mix(fur, belly, 0.3), 0.018, { a: 0.8 });
      }
    }
    p.both(() => {
      p.spline([[0.38, -0.02], [0.58, 0.16], [0.58, 0.50], [0.42, 0.72], [0.33, 0.40], [0.35, 0.10]]);
      p.g.fillStyle = p.vgrad(0.45, -0.02, 0.72, mix(fur, deep, 0.4), deep); p.g.fill();
      p.outline(dark(deep, 0.4));
      p.flatOval(0.14, 0.76, 0.10, 0.05, beak);
      p.tri(0.38, -0.34, 0.14, -0.50, 0.40, -0.84, fur, deep);
    });
    p.oval(0, -0.22, 0.46, 0.32, light(fur, 0.16), fur, { glow: true, gloss: true });
    p.both(() => p.flatOval(0.19, -0.20, 0.22, 0.21, light(belly, 0.2)));
    p.eye(-0.19, -0.20, 0.13, [255, 213, 79, 1], { glowy: true });
    p.eye(0.19, -0.20, 0.13, [255, 213, 79, 1], { glowy: true });
    p.both(() => p.brow(0.20, -0.38, 0.18, -0.35, deep));
    p.tri(-0.06, -0.12, 0.06, -0.12, 0, 0.03, beak, [255, 143, 0, 1], { line: false });
  },

  cat(p) {
    const fur = p.pri, deep = dark(fur, 0.32), belly = light(p.sec, 0.55);
    p.tube([[0.18, 0.70], [0.46, 0.78], [0.68, 0.62], [0.74, 0.36], [0.62, 0.14]], [0.18, 0.17, 0.15, 0.14, 0.12], fur, deep, { glow: true });
    p.star(0.60, 0.10, 0.10, 0.055, 5, 0, [255, 245, 157, 1], [255, 179, 0, 1]);
    p.sitting(light(fur, 0.06), deep, belly, belly, mix(belly, fur, 0.5));
    p.star(0, 0.52, 0.085, 0.045, 5, 0, [255, 245, 157, 1], [255, 179, 0, 1]);
    p.both(() => {
      p.tri(0.42, -0.22, 0.12, -0.48, 0.38, -0.82, fur, deep);
      p.tri(0.35, -0.29, 0.19, -0.45, 0.36, -0.70, [248, 187, 208, 1], [225, 160, 192, 1], { line: false });
    });
    p.headFace(light(fur, 0.14), fur, { iris: [255, 213, 79, 1], slit: true, noseY: 0.06, noseW: 0.04, mouthY: 0.095 });
    p.star(0, -0.34, 0.05, 0.025, 5, 0, [255, 245, 157, 1], GOLD);
    p.star(-0.13, -0.30, 0.03, 0.015, 5, 0, [255, 245, 157, 1], GOLD);
    p.star(0.13, -0.30, 0.03, 0.015, 5, 0, [255, 245, 157, 1], GOLD);
    p.blush(-0.30, 0.05, 0.06);
    p.blush(0.30, 0.05, 0.06);
    p.whiskers(0, 0.08, 0.30);
  },

  wolf(p) {
    const fur = mix([109, 127, 146, 1], p.pri, 0.22), deep = dark(fur, 0.35), lightC = mix([220, 230, 236, 1], p.sec, 0.35);
    p.tube([[0.16, 0.70], [0.44, 0.80], [0.68, 0.70], [0.78, 0.52]], [0.20, 0.24, 0.20, 0.10], fur, deep, { glow: true });
    p.flatOval(0.78, 0.52, 0.09, 0.08, lightC);
    p.oval(0, 0.47, 0.36, 0.35, light(fur, 0.1), deep, { glow: true, gloss: true });
    p.paws(0.78, 0.14, lightC, mix(lightC, fur, 0.5));
    p.spline([[-0.44, 0.16], [-0.54, 0.34], [-0.32, 0.30], [-0.30, 0.50], [-0.13, 0.40], [0, 0.56], [0.13, 0.40], [0.30, 0.50], [0.32, 0.30], [0.54, 0.34], [0.44, 0.16]]);
    p.g.fillStyle = p.vgrad(0, 0.16, 0.56, lightC, mix(lightC, fur, 0.3)); p.g.fill();
    p.both(() => {
      p.tri(0.40, -0.20, 0.12, -0.50, 0.36, -0.92, light(fur, 0.05), deep);
      p.tri(0.33, -0.28, 0.18, -0.46, 0.34, -0.76, dark(fur, 0.5), dark(fur, 0.7), { line: false });
    });
    p.flatOval(-0.25, 0.08, 0.22, 0.16, lightC);
    p.flatOval(0.25, 0.08, 0.22, 0.16, lightC);
    p.headFace(light(fur, 0.14), fur, { iris: p.acc, glowy: true, noseY: 0.02, noseW: 0.055, mouthY: 0.09 });
    p.both(() => p.brow(0.17, -0.25, 0.14, -0.5));
    p.both(() => p.tri(0.035, 0.125, 0.07, 0.125, 0.05, 0.185, WHITE, WHITE, { bulge: 0, line: false }));
    p.sparkle(0, -0.33, 0.055, p.acc, 0.95);
  },

  falcon(p) {
    const gold = p.pri, orange = p.acc, deep = dark(orange, 0.25), cream = light(p.sec, 0.5), beak = [255, 224, 130, 1];
    p.both(() => p.featherFan(0.20, 0.02, -1.75, -0.25, 6, 0.60, 0.62, 0.12, gold, deep, { glow: true }));
    p.featherFan(0, 0.66, 1.25, 1.89, 3, 0.26, 0.26, 0.07, gold, deep);
    p.oval(0, 0.30, 0.27, 0.44, light(gold, 0.1), orange, { glow: true, gloss: true });
    p.flatOval(0, 0.34, 0.17, 0.32, cream);
    p.star(0, 0.55, 0.09, 0.05, 8, 0, [255, 245, 157, 1], [255, 179, 0, 1]);
    p.paws(0.76, 0.10, beak, [255, 179, 0, 1], 0.09, 0.05);
    p.headFace(light(gold, 0.18), gold, { iris: [255, 179, 0, 1], eyeY: -0.22, eyeDX: 0.12, eyeR: 0.08, noseY: -0.14, noseW: 0.07, mouthY: 0.10, hx: 0, hy: -0.20, hrx: 0.30, hry: 0.27 });
    p.both(() => p.brow(0.12, -0.32, 0.12, -0.5, [78, 52, 46, 1]));
    p.tri(-0.07, -0.14, 0.07, -0.14, 0, 0.10, beak, [255, 179, 0, 1]);
  },

  rabbit(p) {
    const fur = p.pri, deep = mix(p.pri, p.sec, 0.75), pink = [255, 193, 227, 1];
    p.flatOval(0.30, 0.70, 0.13, 0.12, WHITE);
    p.oval(0, 0.47, 0.33, 0.35, WHITE, deep, { glow: true, gloss: true });
    p.paws(0.78, 0.12, WHITE, light(deep, 0.3), 0.11, 0.08);
    p.both(() => {
      p.tube([[0.17, -0.36], [0.24, -0.64], [0.30, -0.92]], [0.17, 0.20, 0.10], WHITE, deep, { glow: true });
      p.tube([[0.17, -0.38], [0.24, -0.63], [0.29, -0.86]], [0.08, 0.11, 0.04], pink, mix(pink, deep, 0.4), { line: false });
    });
    p.headFace(WHITE, light(deep, 0.25), { iris: [46, 156, 150, 1], eyeY: -0.10, noseY: 0.04, noseW: 0.035, mouthY: 0.075, hx: 0, hy: -0.10, hrx: 0.42, hry: 0.34 });
    p.flatOval(-0.022, 0.135, 0.024, 0.032, WHITE);
    p.flatOval(0.022, 0.135, 0.024, 0.032, WHITE);
    p.blush(-0.29, 0.05, 0.065);
    p.blush(0.29, 0.05, 0.065);
    p.star(0, -0.30, 0.05, 0.025, 5, 0, [178, 235, 242, 1], p.acc);
    p.star(0, 0.50, 0.07, 0.035, 5, 0, [178, 235, 242, 1], p.acc);
  },

  tiger(p) {
    const fur = p.pri, deep = dark(fur, 0.3), darkC = dark(fur, 0.72), cream = light(p.sec, 0.7);
    p.tube([[0.18, 0.70], [0.48, 0.80], [0.72, 0.66], [0.80, 0.40]], [0.17, 0.18, 0.16, 0.12], fur, deep, { glow: true });
    p.flatOval(0.80, 0.40, 0.08, 0.08, darkC);
    p.oval(0, 0.47, 0.36, 0.35, light(fur, 0.08), deep, { glow: true, gloss: true });
    p.flatOval(0, 0.52, 0.15, 0.26, cream);
    for (const y of [0.34, 0.48, 0.62]) p.both(() => p.stripe(0.42, y, 0.19, y + 0.04, 0.035, darkC));
    p.paws(0.78, 0.13, fur, deep);
    p.both(() => {
      p.flatOval(0.33, -0.40, 0.13, 0.12, fur);
      p.flatOval(0.33, -0.39, 0.07, 0.065, cream);
    });
    p.flatOval(-0.14, 0.10, 0.14, 0.11, cream);
    p.flatOval(0.14, 0.10, 0.14, 0.11, cream);
    p.headFace(light(fur, 0.14), fur, { iris: [255, 238, 88, 1], glowy: true, noseY: 0.05, mouthY: 0.09 });
    p.stripe(0, -0.48, 0, -0.30, 0.03, darkC);
    p.both(() => {
      p.stripe(0.14, -0.46, 0.11, -0.31, 0.028, darkC);
      p.stripe(0.52, 0.0, 0.34, 0.03, 0.03, darkC);
      p.stripe(0.52, 0.11, 0.36, 0.11, 0.03, darkC);
    });
    p.both(() => p.brow(0.17, -0.25, 0.14, -0.4));
    p.whiskers(0, 0.09, 0.26);
  },

  deer(p) {
    const fur = mix(p.pri, [200, 159, 122, 1], 0.45), deep = dark(fur, 0.3), cream = light(p.sec, 0.55), orb = [255, 229, 127, 1];
    p.both(() => {
      const branches = [
        [[0.15, -0.42], [0.27, -0.66], [0.29, -0.93]],
        [[0.24, -0.62], [0.40, -0.66], [0.50, -0.82]],
        [[0.19, -0.52], [0.36, -0.52], [0.47, -0.60]],
      ];
      for (const b of branches) {
        p.strokePath(b, orb, 0.13, { a: 0.16 });
        p.strokePath(b, dark(fur, 0.55), 0.065);
        p.strokePath(b, cream, 0.038);
      }
      p.dot(0.29, -0.93, 0.03, orb, 0.75 + 0.25 * p.wave(2));
      p.dot(0.50, -0.82, 0.026, orb, 0.75 + 0.25 * p.wave(2));
      p.dot(0.47, -0.60, 0.024, orb, 0.75 + 0.25 * p.wave(2));
    });
    p.oval(0, 0.47, 0.32, 0.35, light(fur, 0.06), deep, { glow: true, gloss: true });
    p.flatOval(0, 0.52, 0.14, 0.26, cream);
    for (const [x, y] of [[0.20, 0.30], [-0.12, 0.40], [0.24, 0.52], [-0.22, 0.58], [0.06, 0.70]]) p.flatOval(x, y, 0.03, 0.03, cream);
    p.paws(0.78, 0.12, [93, 64, 55, 1], [62, 39, 35, 1], 0.10, 0.07);
    p.both(() => {
      p.feather(0.30, -0.28, 0.66, -0.46, 0.10, fur, deep, { line: true });
      p.feather(0.33, -0.29, 0.58, -0.43, 0.055, [248, 187, 208, 1], [225, 160, 192, 1], { line: false });
    });
    p.headFace(light(fur, 0.14), fur, { iris: [93, 64, 55, 1], eyeY: -0.15, eyeDX: 0.15, eyeR: 0.09, noseY: 0.06, noseW: 0.06, mouthY: 0.11, hrx: 0.36, hry: 0.36 });
    p.blush(-0.27, 0.0, 0.055);
    p.blush(0.27, 0.0, 0.055);
    p.sparkle(0, -0.34, 0.05, orb, 0.95);
  },

  bear(p) {
    const top = p.sec, bot = p.pri, ice = p.acc;
    p.oval(0, 0.46, 0.40, 0.36, top, bot, { glow: true, gloss: true });
    p.paws(0.77, 0.17, top, mix(top, bot, 0.6), 0.15, 0.09);
    p.sparkle(0, 0.46, 0.08, ice, 0.95);
    p.both(() => {
      p.spline([[0.40, 0.22], [0.46, 0.08], [0.53, 0.22], [0.46, 0.38]]);
      p.g.fillStyle = p.vgrad(0.46, 0.08, 0.38, [225, 245, 254, 1], [100, 181, 246, 1]); p.g.fill();
      p.flatOval(0.33, -0.40, 0.12, 0.11, top);
      p.flatOval(0.33, -0.39, 0.065, 0.06, [207, 216, 220, 1]);
    });
    p.headFace(top, mix(top, bot, 0.7), { iris: [55, 71, 79, 1], eyeY: -0.12, eyeDX: 0.19, eyeR: 0.075, noseY: 0.01, noseW: 0.06, mouthY: 0.08, hx: 0, hy: -0.10, hrx: 0.42, hry: 0.35 });
    p.flatOval(0, 0.07, 0.18, 0.13, WHITE);
    p.blush(-0.30, 0.04, 0.06, [144, 202, 249, 1]);
    p.blush(0.30, 0.04, 0.06, [144, 202, 249, 1]);
  },

  shark(p) {
    const top = p.pri, deep = dark(p.pri, 0.35), belly = light(p.sec, 0.55);
    p.tri(-0.44, -0.10, -0.50, 0.02, -0.84, -0.54, top, deep, { glow: false });
    p.tri(-0.44, 0.0, -0.50, 0.10, -0.76, 0.38, top, deep);
    p.tri(-0.06, -0.28, 0.30, -0.28, -0.02, -0.76, top, deep, { glow: false });
    p.spline([[0.74, 0.02], [0.52, -0.22], [0.14, -0.34], [-0.26, -0.26], [-0.52, -0.08], [-0.26, 0.16], [0.14, 0.30], [0.52, 0.24]]);
    p.g.fillStyle = p.vgrad(0.1, -0.34, 0.30, top, belly); p.g.fill();
    p.outline(dark(deep, 0.4));
    p.tri(0.14, 0.20, 0.40, 0.22, 0.0, 0.58, top, deep);
    for (const x of [0.10, 0.18, 0.26]) {
      p.strokePath([[x, -0.10], [x - 0.03, 0.0], [x, 0.10]], deep, 0.018, { a: 0.7 });
    }
    p.strokePath([[0.70, 0.07], [0.56, 0.17], [0.40, 0.14]], dark(deep, 0.5), 0.022);
    for (let i = 0; i < 4; i++) {
      const x = 0.64 - i * 0.065, y = 0.07 + (0.70 - x) * 0.2;
      p.tri(x, y, x + 0.05, y - 0.005, x + 0.025, y + 0.05, WHITE, WHITE, { bulge: 0, line: false });
    }
    p.eye(0.50, -0.07, 0.075, p.acc, { glowy: true });
    p.blush(0.40, 0.06, 0.045);
    for (const [x, y] of [[0.34, 0.20], [0.14, 0.26], [-0.08, 0.22], [-0.28, 0.12]]) p.dot(x, y, 0.014, p.acc, 0.8);
  },

  dolphin(p) {
    const top = p.pri, deep = dark(p.pri, 0.35), belly = light(p.sec, 0.5);
    for (const r of [0.46, 0.34]) {
      p.g.beginPath();
      p.g.save(); p.g.translate(0, 0.80); p.g.scale(r, r * 0.15); p.g.arc(0, 0, 1, 0, TAU); p.g.restore();
      p.g.lineWidth = 0.014; p.g.strokeStyle = css(p.m(p.acc), r > 0.4 ? 0.5 : 0.8); p.g.stroke();
    }
    p.flatOval(0.70, -0.08, 0.15, 0.055, mix(belly, top, 0.3));
    p.tri(-0.30, -0.02, 0.02, -0.10, -0.26, -0.40, top, deep);
    p.tri(-0.62, 0.36, -0.56, 0.46, -0.86, 0.32, top, deep);
    p.tri(-0.62, 0.40, -0.55, 0.47, -0.50, 0.70, top, deep);
    p.tube([[-0.60, 0.42], [-0.40, 0.18], [-0.10, 0.0], [0.22, -0.10], [0.52, -0.12]], [0.08, 0.22, 0.32, 0.30, 0.20], top, belly, { glow: true });
    p.tri(0.10, 0.12, 0.30, 0.05, 0.05, 0.42, top, deep);
    p.eye(0.54, -0.16, 0.06, [13, 71, 161, 1]);
    p.strokePath([[0.82, -0.06], [0.66, 0.0], [0.52, -0.03]], dark(deep, 0.5), 0.02);
    p.blush(0.44, -0.04, 0.04);
    for (const [x, y] of [[-0.10, 0.30], [0.12, 0.34], [0.34, 0.14]]) p.dot(x, y, 0.014, p.acc, 0.7 + 0.3 * p.wave(2));
  },

  dragon(p) { dragon(p, false); },
  cosmicDragon(p) { dragon(p, true); },

  phoenix(p) {
    const red = mix(p.pri, p.acc, 0.4), gold = p.sec, beak = [255, 179, 0, 1];
    p.soft(0, 0.2, 0.6, gold, 0.28);
    p.both(() => {
      p.featherFan(0.18, 0.06, -1.55, -0.25, 6, 0.56, 0.70, 0.12, gold, red, { glow: true });
      p.flame(0.50, -0.40, 0.22, 0.055, red, gold, { ph: 0.1 });
      p.flame(0.80, -0.10, 0.22, 0.055, red, gold, { ph: 0.35 });
    });
    p.flame(-0.14, 0.66, 0.46, 0.10, red, gold, { flip: true, ph: 0 });
    p.flame(0.14, 0.66, 0.46, 0.10, red, gold, { flip: true, ph: 0.4 });
    p.flame(0, 0.70, 0.62, 0.12, p.pri, gold, { flip: true, ph: 0.2 });
    p.oval(0, 0.30, 0.27, 0.42, light(red, 0.1), dark(red, 0.3), { glow: true, gloss: true });
    p.flatOval(0, 0.34, 0.16, 0.30, gold);
    p.paws(0.74, 0.10, beak, [255, 143, 0, 1], 0.09, 0.05);
    p.flame(0, -0.38, 0.34, 0.08, red, gold, { ph: 0 });
    p.both(() => p.flame(0.10, -0.36, 0.26, 0.065, red, gold, { lean: 0.3, ph: 0.3 }));
    p.oval(0, -0.20, 0.25, 0.24, light(red, 0.2), red, { glow: true, gloss: true });
    p.eye(-0.11, -0.21, 0.07, gold, { glowy: true });
    p.eye(0.11, -0.21, 0.07, gold, { glowy: true });
    p.tri(-0.06, -0.12, 0.06, -0.12, 0, 0.0, beak, [255, 143, 0, 1]);
  },

  unicorn(p) {
    const white = WHITE, bot = light(p.pri, 0.75), hoof = [255, 213, 79, 1];
    p.both(() => {
      for (let i = 0; i < 3; i++) {
        const o = i * 0.05;
        p.tube([[0.18, 0.70 - o], [0.46 + o, 0.80], [0.68 + o, 0.66], [0.74 + o, 0.40]], [0.12, 0.14, 0.12, 0.03], RAINBOW[i * 2], dark(RAINBOW[i * 2], 0.15), { line: false });
      }
    });
    p.oval(0, 0.47, 0.30, 0.35, white, bot, { glow: true, gloss: true });
    p.paws(0.78, 0.12, hoof, [255, 160, 0, 1], 0.10, 0.07);
    p.both(() => {
      for (let i = 0; i < 5; i++) {
        const c = RAINBOW[i];
        p.tube([[0.16 + 0.03 * i, -0.44], [0.40 + 0.02 * i, -0.30 + 0.04 * i], [0.52 + 0.02 * i, -0.04 + 0.12 * i], [0.46 + 0.02 * i, 0.24 + 0.10 * i]], [0.10, 0.12, 0.11, 0.03], light(c, 0.2), c, { line: false });
      }
    });
    p.both(() => {
      p.tri(0.26, -0.36, 0.10, -0.46, 0.28, -0.70, white, bot);
      p.tri(0.22, -0.42, 0.13, -0.47, 0.25, -0.62, [248, 187, 208, 1], [225, 160, 192, 1], { line: false });
    });
    p.tri(-0.07, -0.42, 0.07, -0.42, 0, -0.98, [255, 245, 157, 1], [255, 179, 0, 1]);
    for (const y of [-0.50, -0.60, -0.70, -0.80]) {
      p.strokePath([[-0.08, y + 0.04], [0.08, y - 0.04]], [255, 143, 0, 1], 0.02, { a: 0.8 });
    }
    p.oval(0, -0.12, 0.34, 0.40, white, bot, { glow: true, gloss: true });
    p.flatOval(0, 0.15, 0.21, 0.15, white);
    p.eye(-0.16, -0.14, 0.095, mix(p.pri, p.sec, 0.4), { glowy: true });
    p.eye(0.16, -0.14, 0.095, mix(p.pri, p.sec, 0.4), { glowy: true });
    p.both(() => {
      p.strokePath([[0.24, -0.20], [0.30, -0.25]], [27, 16, 32, 1], 0.02);
      p.strokePath([[0.25, -0.15], [0.32, -0.17]], [27, 16, 32, 1], 0.02);
    });
    p.blush(-0.27, 0.04, 0.06);
    p.blush(0.27, 0.04, 0.06);
    p.mouth(0, 0.22, 0.06, dark(p.pri, 0.5));
  },

  griffin(p) {
    const amber = p.pri, deep = dark(amber, 0.4), cream = p.sec, glowC = p.acc, talon = [255, 213, 79, 1];
    p.both(() => p.featherFan(0.20, 0.08, -1.7, -0.25, 6, 0.58, 0.66, 0.12, light(amber, 0.2), deep, { glow: true }));
    p.tube([[0.18, 0.72], [0.46, 0.82], [0.68, 0.70]], [0.09, 0.10, 0.08], amber, deep);
    p.oval(0.72, 0.66, 0.10, 0.12, glowC, dark(glowC, 0.25), { glow: true });
    p.oval(0, 0.47, 0.33, 0.35, light(amber, 0.1), deep, { glow: true, gloss: true });
    p.both(() => p.flatOval(0.36, 0.74, 0.11, 0.07, amber));
    p.flatOval(0, 0.52, 0.14, 0.26, mix(cream, amber, 0.3));
    for (let i = -3; i <= 3; i++) {
      const x = i * 0.075;
      p.feather(x, 0.08, x * 1.15, 0.30 - Math.abs(i) * 0.012, 0.05, WHITE, mix(cream, amber, 0.4), { line: false });
    }
    p.paws(0.78, 0.12, talon, [255, 160, 0, 1], 0.10, 0.06);
    p.both(() => p.tri(0.24, -0.38, 0.08, -0.46, 0.36, -0.74, amber, deep));
    p.oval(0, -0.18, 0.33, 0.30, WHITE, mix(cream, amber, 0.35), { glow: true, gloss: true });
    p.eye(-0.13, -0.22, 0.08, [255, 160, 0, 1], { glowy: true });
    p.eye(0.13, -0.22, 0.08, [255, 160, 0, 1], { glowy: true });
    p.both(() => p.brow(0.13, -0.33, 0.15, -0.55, deep));
    p.tri(-0.11, -0.13, 0.11, -0.13, 0.01, 0.14, talon, [255, 143, 0, 1]);
  },

  kraken(p) {
    const top = p.pri, deep = dark(p.pri, 0.4), pink = p.sec;
    const order = [0, 5, 1, 4, 2, 3];
    for (const i of order) {
      const x0 = -0.35 + i * 0.14, s = x0 < 0 ? -1 : 1;
      p.tube([[x0, 0.14], [x0 * 1.25, 0.40], [x0 * 1.7 + s * 0.05, 0.60], [x0 * 1.7 + s * 0.15, 0.72]], [0.16, 0.14, 0.10, 0.03], light(top, 0.1), deep, { glow: true });
      p.flatOval(x0 * 1.25, 0.40, 0.022, 0.022, pink, { a: 0.8 });
      p.flatOval(x0 * 1.7 + s * 0.05, 0.57, 0.018, 0.018, pink, { a: 0.8 });
    }
    p.oval(0, -0.18, 0.48, 0.42, light(top, 0.18), deep, { glow: true, gloss: true });
    p.flatOval(0.20, -0.40, 0.05, 0.05, pink, { a: 0.35 });
    p.flatOval(-0.30, -0.26, 0.04, 0.04, pink, { a: 0.3 });
    p.sparkle(-0.22, -0.42, 0.05, p.acc, 0.6 + 0.4 * p.wave(2));
    p.sparkle(0.22, -0.44, 0.04, p.acc, 0.6 + 0.4 * p.wave(2, 0.5));
    p.sparkle(0, -0.34, 0.035, WHITE, 0.9);
    p.eye(-0.19, -0.10, 0.11, p.acc, { glowy: true });
    p.eye(0.19, -0.10, 0.11, p.acc, { glowy: true });
    p.both(() => p.brow(0.19, -0.26, 0.16, -0.35, deep));
    p.mouth(0, 0.05, 0.09, dark(deep, 0.4));
    p.blush(-0.34, 0.02, 0.06);
    p.blush(0.34, 0.02, 0.06);
  },

  dinosaur(p) {
    const top = p.pri, deep = dark(p.pri, 0.38), belly = p.sec, glowC = p.acc;
    p.tube([[-0.34, 0.40], [-0.58, 0.52], [-0.78, 0.44], [-0.88, 0.26]], [0.30, 0.22, 0.14, 0.04], top, deep, { glow: true });
    for (let i = 0; i < 5; i++) {
      const t = i / 4;
      const bx = 0.10 + (-0.38 - 0.10) * t, by = -0.18 + (0.20 + 0.18) * t;
      p.tri(bx - 0.05, by - 0.01, bx + 0.05, by - 0.02, bx - 0.02, by - 0.15, light(glowC, 0.2), dark(glowC, 0.2));
    }
    p.spline([[0.28, -0.20], [0.32, 0.10], [0.28, 0.42], [0.06, 0.62], [-0.24, 0.66], [-0.46, 0.50], [-0.42, 0.26], [-0.18, 0.02], [0.06, -0.18]]);
    p.g.fillStyle = p.vgrad(0, -0.20, 0.66, light(top, 0.1), deep); p.g.fill();
    p.outline(dark(deep, 0.4));
    p.flatOval(0.12, 0.38, 0.26, 0.26, belly);
    p.strokePath([[-0.34, 0.20], [-0.24, 0.10], [-0.14, 0.22]], glowC, 0.02, { a: 0.8 });
    p.strokePath([[-0.38, 0.38], [-0.26, 0.28], [-0.14, 0.40]], glowC, 0.02, { a: 0.8 });
    p.oval(0.02, 0.52, 0.22, 0.22, light(top, 0.05), deep, { glow: true });
    p.oval(0.14, 0.78, 0.20, 0.065, top, deep);
    for (const x of [0.26, 0.31, 0.36]) p.tri(x, 0.775, x + 0.03, 0.775, x + 0.045, 0.84, WHITE, WHITE, { bulge: 0, line: false });
    p.oval(0.36, 0.18, 0.08, 0.04, top, deep);
    p.oval(0.30, 0.24, 0.07, 0.035, top, deep);
    p.spline([[0.42, -0.10], [0.72, -0.10], [0.76, 0.02], [0.52, 0.07], [0.38, 0.0]]);
    p.g.fillStyle = p.vgrad(0.55, -0.10, 0.07, belly, mix(belly, top, 0.5)); p.g.fill();
    p.spline([[0.28, -0.50], [0.58, -0.52], [0.80, -0.38], [0.84, -0.20], [0.70, -0.14], [0.44, -0.12], [0.26, -0.20]]);
    p.g.fillStyle = p.vgrad(0.55, -0.52, -0.12, light(top, 0.14), top); p.g.fill();
    for (const x of [0.48, 0.57, 0.66, 0.75]) p.tri(x, -0.135, x + 0.045, -0.135, x + 0.022, -0.085, WHITE, WHITE, { bulge: 0, line: false });
    p.eye(0.52, -0.34, 0.075, [212, 225, 87, 1], { glowy: true });
    p.brow(0.52, -0.45, 0.14, 0.45, deep);
    p.dot(0.77, -0.32, 0.012, deep, 0.9);
    p.blush(0.56, -0.22, 0.04);
  },

  lion(p) {
    const tan = [255, 204, 128, 1], orange = p.pri, deepTan = mix([255, 167, 38, 1], orange, 0.4);
    p.tube([[0.18, 0.72], [0.46, 0.82], [0.68, 0.70]], [0.09, 0.10, 0.08], tan, deepTan);
    p.oval(0.72, 0.66, 0.10, 0.12, p.acc, dark(orange, 0.2), { glow: true });
    p.oval(0, 0.52, 0.34, 0.30, tan, deepTan, { glow: true, gloss: true });
    p.paws(0.78, 0.13, tan, deepTan);
    p.soft(0, -0.10, 0.92, p.acc, 0.32);
    p.star(0, -0.10, 0.72, 0.57, 12, 0, p.acc, dark(orange, 0.25));
    p.star(0, -0.10, 0.63, 0.50, 12, Math.PI / 12, light(p.sec, 0.25), mix(p.acc, orange, 0.5));
    p.both(() => {
      p.flatOval(0.36, -0.36, 0.10, 0.09, tan);
      p.flatOval(0.36, -0.36, 0.05, 0.045, [248, 187, 208, 1]);
    });
    p.oval(0, -0.08, 0.33, 0.30, light(tan, 0.3), tan, { glow: true, gloss: true });
    p.flatOval(-0.12, 0.07, 0.13, 0.10, light(p.sec, 0.75));
    p.flatOval(0.12, 0.07, 0.13, 0.10, light(p.sec, 0.75));
    p.eye(-0.15, -0.14, 0.075, [255, 160, 0, 1]);
    p.eye(0.15, -0.14, 0.075, [255, 160, 0, 1]);
    p.both(() => p.brow(0.15, -0.24, 0.13, -0.4));
    p.nose(0, 0.0, 0.055, [141, 75, 58, 1]);
    p.mouth(0, 0.05, 0.08);
    p.spline([[-0.16, -0.82], [-0.17, -0.95], [-0.085, -0.89], [0, -0.97], [0.085, -0.89], [0.17, -0.95], [0.16, -0.82]]);
    p.g.fillStyle = p.vgrad(0, -0.97, -0.82, [255, 245, 157, 1], [255, 179, 0, 1]); p.g.fill();
    p.dot(0, -0.88, 0.02, [255, 82, 82, 1], 1);
    p.dot(-0.095, -0.915, 0.016, [64, 196, 255, 1], 1);
    p.dot(0.095, -0.915, 0.016, [64, 196, 255, 1], 1);
  },

  panther(p) {
    const top = dark(p.pri, 0.45), bot = dark(p.pri, 0.78), lilac = mix(top, p.sec, 0.3), eyeC = light(p.acc, 0.2);
    p.tube([[0.18, 0.74], [0.52, 0.84], [0.78, 0.66], [0.80, 0.36], [0.66, 0.14]], [0.13, 0.13, 0.11, 0.10, 0.07], top, bot, { glow: true });
    p.flame(0.66, 0.14, 0.26, 0.07, p.acc, light(p.sec, 0.2));
    p.oval(0, 0.47, 0.30, 0.34, top, bot, { glow: true, gloss: true });
    p.sparkle(0, 0.50, 0.07, eyeC, 0.95);
    p.paws(0.78, 0.12, top, bot, 0.11, 0.08);
    p.both(() => {
      p.tri(0.36, -0.26, 0.10, -0.50, 0.30, -0.92, top, bot);
      p.tri(0.29, -0.34, 0.15, -0.49, 0.28, -0.76, mix(p.acc, bot, 0.3), dark(p.acc, 0.6), { line: false });
    });
    p.oval(0, -0.14, 0.40, 0.33, light(top, 0.1), bot, { glow: true, gloss: true });
    p.flatOval(0, 0.09, 0.18, 0.12, lilac);
    p.eye(-0.16, -0.13, 0.085, eyeC, { slit: true, glowy: true });
    p.eye(0.16, -0.13, 0.085, eyeC, { slit: true, glowy: true });
    p.nose(0, 0.05, 0.04, p.acc);
    p.mouth(0, 0.085, 0.07, light(p.sec, 0.3));
    p.whiskers(0, 0.08, 0.30, light(p.sec, 0.4));
  },

  eagle(p) {
    const blue = p.pri, navy = dark(blue, 0.55), white = p.sec, gold = p.acc;
    p.both(() => p.featherFan(0.20, 0.06, -1.05, 0.55, 7, 0.56, 0.74, 0.13, light(blue, 0.1), navy, { glow: true }));
    p.featherFan(0, 0.68, 1.2, 1.94, 3, 0.26, 0.26, 0.08, white, mix(blue, navy, 0.5));
    p.oval(0, 0.32, 0.30, 0.44, light(blue, 0.1), navy, { glow: true, gloss: true });
    p.flatOval(0, 0.34, 0.20, 0.34, white);
    for (let row = 0; row < 3; row++) {
      for (let i = -1; i <= 1; i++) {
        const x = i * 0.12 + (row % 2 ? 0.06 : 0);
        const y = 0.18 + row * 0.13;
        p.strokePath([[x - 0.05, y], [x, y + 0.06], [x + 0.05, y]], mix(blue, white, 0.4), 0.016, { a: 0.8 });
      }
    }
    p.paws(0.78, 0.11, gold, dark(gold, 0.3), 0.10, 0.055);
    p.both(() => p.sparkle(0.58, -0.06, 0.045, white, 0.9));
    p.oval(0, -0.18, 0.30, 0.27, WHITE, mix(white, blue, 0.35), { glow: true, gloss: true });
    p.eye(-0.12, -0.20, 0.075, [255, 179, 0, 1]);
    p.eye(0.12, -0.20, 0.075, [255, 179, 0, 1]);
    p.both(() => p.brow(0.12, -0.30, 0.15, -0.55));
    p.tri(-0.10, -0.12, 0.10, -0.12, 0.01, 0.12, gold, dark(gold, 0.25));
    p.dot(-0.03, -0.07, 0.012, [78, 52, 46, 1], 0.9);
    p.dot(0.03, -0.07, 0.012, [78, 52, 46, 1], 0.9);
  },

  pegasus(p) {
    const body1 = p.pri, top = WHITE, deep = dark(p.pri, 0.35), glowC = p.acc, hoof = [255, 213, 79, 1];
    p.featherFan(-0.12, 0.08, -2.5, -1.0, 6, 0.62, 0.74, 0.12, p.sec, mix(p.sec, body1, 0.6), { glow: true });
    p.both(() => p.featherFan(0.12, 0.08, -0.6, -2.1, 6, 0.62, 0.74, 0.12, p.sec, mix(p.sec, body1, 0.6), { glow: false }));
    p.tube([[-0.60, 0.20], [-0.78, 0.34], [-0.80, 0.58], [-0.70, 0.80]], [0.10, 0.16, 0.14, 0.03], p.sec, mix(glowC, body1, 0.4), { glow: true });
    for (const x of [-0.40, 0.04, -0.28, 0.18]) {
      p.tube([[x, 0.50], [x, 0.82]], [0.12, 0.09], x < -0.2 || x > 0.1 ? body1 : top, deep);
      p.flatOval(x, 0.84, 0.06, 0.03, hoof);
    }
    p.spline([[-0.54, 0.10], [-0.20, 0.02], [0.12, 0.10], [0.26, 0.34], [0.14, 0.56], [-0.30, 0.62], [-0.58, 0.50], [-0.64, 0.28]]);
    p.g.fillStyle = p.vgrad(-0.2, 0.02, 0.62, top, mix(p.sec, body1, 0.5)); p.g.fill();
    p.g.beginPath();
    p.g.arc(-0.24, 0.34, 0.07, 0, TAU);
    p.g.arc(-0.21, 0.32, 0.06, 0, TAU);
    p.g.fillStyle = css(p.m(glowC)); p.g.fill('evenodd');
    p.tube([[0.02, 0.30], [0.14, 0.04], [0.26, -0.20], [0.34, -0.36]], [0.40, 0.34, 0.28, 0.24], top, mix(p.sec, body1, 0.4), { glow: true });
    p.tube([[0.12, -0.50], [-0.02, -0.30], [-0.14, 0.0], [-0.20, 0.30]], [0.12, 0.20, 0.22, 0.08], p.sec, glowC, { glow: true });
    p.tube([[0.16, -0.46], [0.04, -0.26], [-0.06, 0.04]], [0.07, 0.12, 0.05], WHITE, p.sec, { line: false });
    p.tri(0.20, -0.50, 0.36, -0.54, 0.26, -0.82, top, body1);
    p.spline([[0.18, -0.46], [0.44, -0.54], [0.62, -0.40], [0.78, -0.16], [0.78, -0.04], [0.64, 0.0], [0.44, -0.04], [0.26, -0.14], [0.12, -0.28]]);
    p.g.fillStyle = p.vgrad(0.45, -0.54, 0.0, top, mix(p.sec, body1, 0.4)); p.g.fill();
    p.outline(dark(deep, 0.4));
    p.eye(0.46, -0.34, 0.075, [0, 137, 123, 1], { glowy: true });
    p.dot(0.73, -0.10, 0.012, deep, 0.9);
    p.strokePath([[0.76, -0.03], [0.68, 0.0], [0.62, -0.02]], deep, 0.016);
    p.blush(0.52, -0.18, 0.045);
    p.sparkle(0.56, -0.74, 0.05, glowC, 0.5 + 0.5 * p.wave(2));
  },

  serpent(p) {
    const top = light(p.pri, 0.1), deep = dark(p.pri, 0.45), belly = light(p.sec, 0.4), gold = p.acc;
    const c = [[0.62, 0.58], [0.38, 0.80], [-0.10, 0.85], [-0.50, 0.72], [-0.58, 0.48], [-0.36, 0.32], [0.0, 0.30], [0.30, 0.22], [0.38, 0.0], [0.28, -0.18], [0.10, -0.28]];
    const w = [0.03, 0.10, 0.18, 0.24, 0.26, 0.26, 0.26, 0.24, 0.22, 0.20, 0.19];
    p.tube(c, w, top, deep, { glow: true, gloss: false });
    for (let i = 1; i < c.length - 1; i++) {
      p.flatOval(c[i][0], c[i][1], w[i] * 0.2, w[i] * 0.13, gold, { a: 0.6 });
      p.flatOval(c[i][0], c[i][1] + w[i] * 0.3, w[i] * 0.3, w[i] * 0.08, belly, { a: 0.7 });
    }
    p.sparkle(-0.50, 0.58, 0.045, gold, 0.5 + 0.5 * p.wave(2));
    p.sparkle(0.34, 0.60, 0.04, gold, 0.5 + 0.5 * p.wave(2, 0.4));
    p.oval(0.08, -0.26, 0.36, 0.32, mix(top, deep, 0.5), deep, { glow: true });
    p.g.beginPath(); p.g.arc(0.08, -0.26, 0.29, 0.5, 2.6); p.g.lineWidth = 0.02; p.g.strokeStyle = css(p.m(gold), 0.8); p.g.stroke();
    p.oval(0.08, -0.30, 0.25, 0.21, light(top, 0.12), top, { glow: true, gloss: true });
    p.eye(-0.03, -0.34, 0.075, gold, { slit: true, glowy: true });
    p.eye(0.19, -0.34, 0.075, gold, { slit: true, glowy: true });
    p.mouth(0.08, -0.20, 0.07, dark(deep, 0.5));
    p.strokePath([[0.08, -0.17], [0.08, -0.08]], [255, 82, 82, 1], 0.016);
    p.strokePath([[0.08, -0.08], [0.04, -0.04]], [255, 82, 82, 1], 0.016);
    p.strokePath([[0.08, -0.08], [0.12, -0.04]], [255, 82, 82, 1], 0.016);
  },

  kitsune(p) {
    const cream = light(p.sec, 0.72), red = p.acc, gold = [255, 213, 79, 1];
    p.both(() => {
      p.flame(0.24, 0.70, 0.60, 0.17, red, gold, { lean: 0.8, ph: 0 });
      p.flame(0.14, 0.74, 0.82, 0.18, p.pri, [255, 224, 130, 1], { lean: 0.5, ph: 0.25 });
    });
    p.oval(0, 0.47, 0.34, 0.35, WHITE, cream, { glow: true, gloss: true });
    p.flatOval(0, 0.50, 0.14, 0.26, WHITE);
    p.paws(0.78, 0.13, dark(red, 0.45), dark(red, 0.7));
    p.both(() => {
      p.tri(0.44, -0.20, 0.10, -0.50, 0.42, -0.90, red, cream);
      p.tri(0.36, -0.27, 0.18, -0.44, 0.39, -0.74, [255, 224, 224, 1], [255, 193, 200, 1], { line: false });
    });
    p.oval(0, -0.14, 0.43, 0.35, WHITE, cream, { glow: true, gloss: true });
    p.both(() => {
      p.stripe(0.52, 0.0, 0.32, 0.05, 0.035, red);
      p.stripe(0.50, 0.11, 0.33, 0.12, 0.03, red);
    });
    p.star(0, -0.34, 0.075, 0.03, 4, 0, red, dark(red, 0.2));
    p.eye(-0.17, -0.12, 0.085, [255, 110, 64, 1], { slit: true, glowy: true });
    p.eye(0.17, -0.12, 0.085, [255, 110, 64, 1], { slit: true, glowy: true });
    p.nose(0, 0.07, 0.045);
    p.mouth(0, 0.11, 0.08);
  },

  raccoon(p) {
    const fur = p.pri, deep = dark(fur, 0.3), lightC = p.sec, mask = [38, 50, 56, 1];
    p.tube([[0.18, 0.70], [0.46, 0.82], [0.70, 0.72], [0.80, 0.50]], [0.20, 0.22, 0.20, 0.16], lightC, mix(lightC, fur, 0.5), { glow: true });
    p.flatOval(0.80, 0.50, 0.10, 0.10, mask);
    for (const [ax, ay, bx, by] of [[0.38, 0.66, 0.44, 0.96], [0.54, 0.62, 0.62, 0.92], [0.68, 0.52, 0.88, 0.66]]) {
      p.strokePath([[ax, ay], [bx, by]], mask, 0.07, { a: 0.85 });
    }
    p.oval(0, 0.47, 0.36, 0.35, light(fur, 0.08), deep, { glow: true, gloss: true });
    p.flatOval(0, 0.52, 0.16, 0.27, lightC);
    p.star(0, 0.52, 0.07, 0.035, 5, 0, light(p.acc, 0.4), p.acc);
    p.paws(0.78, 0.13, mask, dark(mask, 0.3));
    p.both(() => {
      p.tri(0.44, -0.02, 0.42, 0.14, 0.60, 0.13, lightC, fur);
      p.flatOval(0.30, -0.44, 0.12, 0.12, fur);
      p.flatOval(0.30, -0.44, 0.07, 0.07, mask);
    });
    p.oval(0, -0.14, 0.42, 0.35, light(fur, 0.16), fur, { glow: true, gloss: true });
    p.flatOval(0, 0.08, 0.30, 0.20, lightC);
    p.stripe(0, -0.50, 0, -0.20, 0.05, lightC);
    p.spline([[0, -0.20], [0.17, -0.24], [0.36, -0.17], [0.44, -0.04], [0.30, 0.04], [0.14, -0.03], [0, -0.05], [-0.14, -0.03], [-0.30, 0.04], [-0.44, -0.04], [-0.36, -0.17], [-0.17, -0.24]]);
    p.g.fillStyle = css(p.m(mask)); p.g.fill();
    p.eye(-0.19, -0.12, 0.075, [255, 213, 79, 1]);
    p.eye(0.19, -0.12, 0.075, [255, 213, 79, 1]);
    p.flatOval(0, 0.10, 0.13, 0.09, WHITE);
    p.nose(0, 0.06, 0.05, [28, 28, 36, 1]);
    p.mouth(0, 0.11, 0.07);
    p.whiskers(0, 0.10, 0.28);
  },

  butterfly(p) {
    const violet = p.pri, pink = p.sec, cyan = p.acc, d = dark(violet, 0.5);
    p.both(() => {
      p.spline([[0.06, -0.10], [0.30, -0.48], [0.62, -0.62], [0.80, -0.40], [0.66, -0.06], [0.34, 0.08]]);
      p.g.fillStyle = p.vgrad(0.4, -0.62, 0.08, light(violet, 0.25), mix(violet, cyan, 0.5)); p.g.fill();
      p.outline(dark(violet, 0.65));
      p.flatOval(0.54, -0.34, 0.10, 0.10, WHITE, { a: 0.55 });
      p.flatOval(0.36, -0.20, 0.05, 0.05, WHITE, { a: 0.5 });
      p.flatOval(0.68, -0.18, 0.04, 0.04, pink, { a: 0.8 });
      p.spline([[0.06, 0.06], [0.36, 0.12], [0.58, 0.30], [0.52, 0.62], [0.30, 0.66], [0.12, 0.40]]);
      p.g.fillStyle = p.vgrad(0.3, 0.06, 0.66, mix(pink, violet, 0.3), mix(violet, cyan, 0.7)); p.g.fill();
      p.outline(dark(violet, 0.65));
      p.flatOval(0.38, 0.44, 0.08, 0.08, WHITE, { a: 0.55 });
      p.flatOval(0.24, 0.30, 0.04, 0.04, WHITE, { a: 0.5 });
    });
    p.tube([[0, -0.24], [0, 0.0], [0, 0.30], [0, 0.54]], [0.14, 0.16, 0.14, 0.07], mix(d, violet, 0.3), dark(violet, 0.75), { glow: true });
    for (const y of [0.06, 0.16, 0.26, 0.36]) {
      p.strokePath([[-0.06, y], [0, y + 0.03], [0.06, y]], light(violet, 0.4), 0.012, { a: 0.6 });
    }
    p.oval(0, -0.31, 0.13, 0.12, mix(d, violet, 0.4), d, { glow: true, gloss: true });
    p.eye(-0.055, -0.31, 0.05, cyan);
    p.eye(0.055, -0.31, 0.05, cyan);
    p.both(() => {
      p.strokePath([[0.04, -0.40], [0.10, -0.58], [0.24, -0.66]], d, 0.022);
      p.dot(0.24, -0.66, 0.022, cyan, 0.9);
    });
    p.sparkle(-0.62, -0.30, 0.05, pink, 0.5 + 0.5 * p.wave(2));
  },

  turtle(p) {
    const shellTop = light(p.pri, 0.1), shellBot = dark(p.pri, 0.4), skin = mix(p.sec, p.pri, 0.2), skinD = dark(skin, 0.3);
    p.flatOval(-0.34, 0.42, 0.13, 0.10, skinD);
    p.flatOval(0.26, 0.44, 0.13, 0.10, skinD);
    p.tri(-0.54, 0.20, -0.54, 0.32, -0.76, 0.32, skin, skinD);
    p.flatOval(0.02, 0.27, 0.58, 0.09, light(p.sec, 0.4));
    p.spline([[-0.54, 0.24], [-0.50, -0.04], [-0.30, -0.32], [0.04, -0.44], [0.36, -0.32], [0.54, -0.04], [0.58, 0.24]]);
    p.g.fillStyle = p.vgrad(0.02, -0.44, 0.24, shellTop, shellBot); p.g.fill();
    p.outline(dark(shellBot, 0.5));
    const hc = [0.04, -0.10];
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 + Math.PI / 6;
      const vx = hc[0] + Math.cos(a) * 0.17, vy = hc[1] + Math.sin(a) * 0.17;
      const ex = hc[0] + Math.cos(a) * 0.7, ey = hc[1] + Math.sin(a) * 0.7;
      p.strokePath([[vx, vy], [ex, ey]], p.acc, 0.02, { a: 0.55 });
      p.dot(vx, vy, 0.014, p.acc, 0.8 + 0.2 * p.wave(2, i / 6));
    }
    p.spline([[hc[0] + 0.17 * Math.cos(Math.PI / 6), hc[1] + 0.17 * Math.sin(Math.PI / 6)], [hc[0] + 0.17 * Math.cos(Math.PI / 2), hc[1] + 0.17 * Math.sin(Math.PI / 2)], [hc[0] + 0.17 * Math.cos((5 * Math.PI) / 6), hc[1] + 0.17 * Math.sin((5 * Math.PI) / 6)], [hc[0] + 0.17 * Math.cos((7 * Math.PI) / 6), hc[1] + 0.17 * Math.sin((7 * Math.PI) / 6)], [hc[0] + 0.17 * Math.cos((3 * Math.PI) / 2), hc[1] + 0.17 * Math.sin((3 * Math.PI) / 2)], [hc[0] + 0.17 * Math.cos((11 * Math.PI) / 6), hc[1] + 0.17 * Math.sin((11 * Math.PI) / 6)]]);
    p.g.lineWidth = 0.022; p.g.strokeStyle = css(p.m(p.acc), 0.9); p.g.stroke();
    p.flatOval(0.54, 0.18, 0.14, 0.12, skin);
    p.oval(0.66, 0.10, 0.20, 0.17, light(skin, 0.15), skin, { glow: true, gloss: true });
    p.eye(0.72, 0.05, 0.055, [51, 105, 30, 1]);
    p.strokePath([[0.74, 0.15], [0.68, 0.20], [0.60, 0.16]], dark(skinD, 0.5), 0.016);
    p.blush(0.62, 0.12, 0.035);
    p.sparkle(-0.62, -0.38, 0.05, p.acc, 0.5 + 0.5 * p.wave(2));
  },

  raven(p) {
    const top = dark(p.pri, 0.25), bot = dark(p.pri, 0.78), sheen = mix(p.pri, p.acc, 0.25);
    p.g.beginPath();
    p.g.save(); p.g.translate(0, 0.80); p.g.scale(0.39, 0.07); p.g.arc(0, 0, 1, 0, TAU); p.g.restore();
    p.g.lineWidth = 0.02; p.g.strokeStyle = css(p.m(p.acc), 0.8); p.g.stroke();
    p.featherFan(-0.34, 0.40, 2.55, 2.95, 3, 0.50, 0.46, 0.09, top, bot);
    p.strokePath([[-0.02, 0.58], [-0.02, 0.79]], [55, 71, 79, 1], 0.035);
    p.strokePath([[0.14, 0.58], [0.12, 0.79]], [55, 71, 79, 1], 0.035);
    p.spline([[0.26, -0.06], [0.36, 0.18], [0.26, 0.46], [0.0, 0.62], [-0.30, 0.58], [-0.44, 0.36], [-0.36, 0.08], [-0.12, -0.10]]);
    p.g.fillStyle = p.vgrad(0, -0.10, 0.62, light(top, 0.1), bot); p.g.fill();
    p.outline(dark(bot, 0.3));
    p.spline([[0.18, 0.02], [0.30, 0.28], [0.12, 0.54], [-0.20, 0.58], [-0.40, 0.38], [-0.30, 0.10]]);
    p.g.fillStyle = p.vgrad(0, 0.02, 0.58, sheen, bot); p.g.fill();
    for (const y of [0.18, 0.30, 0.42]) {
      p.strokePath([[0.10, y], [-0.10, y + 0.08], [-0.30, y + 0.04]], light(sheen, 0.3), 0.014, { a: 0.6 });
    }
    p.oval(0.22, -0.26, 0.25, 0.24, light(top, 0.12), bot, { glow: true, gloss: true });
    p.tri(0.40, -0.36, 0.42, -0.16, 0.80, -0.22, mix(p.pri, p.sec, 0.35), dark(p.pri, 0.6));
    p.eye(0.28, -0.30, 0.075, p.acc, { glowy: true });
    p.sparkle(-0.52, -0.20, 0.05, p.acc, 0.6 + 0.4 * p.wave(2));
  },

  mammoth(p) {
    const fur = p.pri, deep = dark(fur, 0.35), lightC = mix(p.sec, fur, 0.3), ivory = [255, 248, 225, 1];
    p.oval(0, 0.50, 0.42, 0.33, light(fur, 0.05), deep, { glow: true, gloss: true });
    p.paws(0.78, 0.18, fur, deep, 0.15, 0.09);
    p.both(() => {
      p.spline([[0.36, -0.40], [0.62, -0.38], [0.74, -0.10], [0.66, 0.14], [0.46, 0.10], [0.36, -0.10]]);
      p.g.fillStyle = p.vgrad(0.55, -0.40, 0.14, fur, deep); p.g.fill();
      p.flatOval(0.56, -0.12, 0.09, 0.15, [215, 169, 160, 1]);
      p.spline([[0.48, 0.30], [0.54, 0.16], [0.60, 0.30], [0.54, 0.46]]);
      p.g.fillStyle = p.vgrad(0.54, 0.16, 0.46, [224, 247, 250, 1], [128, 222, 234, 1]); p.g.fill();
    });
    p.oval(0, -0.12, 0.44, 0.38, lightC, fur, { glow: true, gloss: true });
    p.spline([[-0.24, -0.38], [-0.14, -0.60], [-0.04, -0.52], [0.0, -0.70], [0.06, -0.52], [0.16, -0.62], [0.24, -0.38]]);
    p.g.fillStyle = p.vgrad(0, -0.70, -0.38, fur, deep); p.g.fill();
    p.tube([[0, 0.0], [0, 0.20], [0.02, 0.42], [0.14, 0.56], [0.26, 0.52]], [0.18, 0.17, 0.15, 0.13, 0.09], lightC, mix(lightC, fur, 0.6));
    for (const y of [0.10, 0.22, 0.34]) {
      p.strokePath([[-0.09, y], [0, y + 0.03], [0.09, y]], deep, 0.014, { a: 0.5 });
    }
    p.both(() => p.tube([[0.17, 0.12], [0.36, 0.30], [0.46, 0.50], [0.36, 0.68]], [0.10, 0.09, 0.07, 0.02], ivory, mix(ivory, fur, 0.25), { glow: true }));
    p.eye(-0.21, -0.14, 0.07, [78, 52, 46, 1]);
    p.eye(0.21, -0.14, 0.07, [78, 52, 46, 1]);
    p.brow(-0.21, -0.25, 0.12, 0.3, deep);
    p.brow(0.21, -0.25, 0.12, -0.3, deep);
    p.blush(-0.33, 0.0, 0.06);
    p.blush(0.33, 0.0, 0.06);
  },

  celestialHound(p) {
    const gold = p.pri, cream = p.sec, deep = dark(gold, 0.3);
    p.tube([[0.20, 0.72], [0.48, 0.76], [0.68, 0.58], [0.72, 0.36]], [0.14, 0.15, 0.13, 0.10], gold, deep, { glow: true });
    p.flatOval(0.72, 0.36, 0.08, 0.08, cream);
    p.oval(0, 0.47, 0.35, 0.35, light(gold, 0.08), deep, { glow: true, gloss: true });
    p.flatOval(0, 0.47, 0.17, 0.27, cream);
    p.paws(0.78, 0.13, cream, mix(cream, gold, 0.5));
    p.strokePath([[-0.27, 0.19], [0, 0.36], [0.27, 0.19]], p.acc, 0.06, { a: 0.9 });
    p.star(0, 0.33, 0.06, 0.03, 5, 0, [255, 245, 157, 1], [255, 179, 0, 1]);
    p.both(() => {
      p.spline([[0.28, -0.44], [0.50, -0.36], [0.58, -0.10], [0.52, 0.10], [0.40, 0.06], [0.32, -0.14]]);
      p.g.fillStyle = p.vgrad(0.45, -0.44, 0.10, mix(deep, gold, 0.3), dark(deep, 0.25)); p.g.fill();
    });
    p.oval(0, -0.14, 0.40, 0.34, light(gold, 0.14), gold, { glow: true, gloss: true });
    p.flatOval(0, 0.09, 0.20, 0.15, cream);
    p.star(0, -0.33, 0.07, 0.03, 5, 0, [255, 245, 157, 1], cream);
    p.g.beginPath();
    p.g.save(); p.g.translate(0, -0.64); p.g.scale(0.25, 0.06); p.g.arc(0, 0, 1, 0, TAU); p.g.restore();
    p.g.lineWidth = 0.03; p.g.strokeStyle = css(p.m([255, 245, 157, 1]), 0.9); p.g.stroke();
    p.eye(-0.16, -0.14, 0.085, [109, 76, 65, 1]);
    p.eye(0.16, -0.14, 0.085, [109, 76, 65, 1]);
    p.nose(0, 0.05, 0.06, [43, 27, 22, 1]);
    p.mouth(0, 0.10, 0.08);
    p.flatOval(0, 0.175, 0.04, 0.05, [255, 143, 163, 1]);
  },
};

// ── Dragão (Rubi e Cósmico compartilham a anatomia, como no app) ──────────
function dragon(p, cosmic) {
  const body1 = cosmic ? mix([43, 30, 122, 1], p.acc, 0.22) : p.pri;
  const body2 = dark(body1, 0.45);
  const belly = cosmic ? p.pri : light(p.sec, 0.55);
  const wingA = cosmic ? mix(p.sec, p.acc, 0.35) : mix(p.pri, p.acc, 0.3);
  const wingB = cosmic ? dark(p.acc, 0.35) : dark(p.pri, 0.5);
  const eyeC = cosmic ? light(p.sec, 0.2) : [255, 213, 79, 1];
  const horn = cosmic ? light(p.sec, 0.4) : [255, 224, 178, 1];
  p.tube([[0.18, 0.70], [0.46, 0.82], [0.70, 0.72], [0.82, 0.50]], [0.18, 0.18, 0.14, 0.07], light(body1, 0.06), body2, { glow: true });
  if (cosmic) p.flame(0.82, 0.48, 0.28, 0.08, p.pri, [255, 224, 130, 1]);
  else p.tri(0.74, 0.52, 0.90, 0.48, 0.90, 0.28, p.acc, dark(p.acc, 0.3));
  p.both(() => {
    p.spline([[0.20, 0.04], [0.44, -0.64], [0.90, -0.66], [0.78, -0.52], [0.84, -0.32], [0.70, -0.30], [0.70, -0.10], [0.56, -0.14], [0.50, 0.06], [0.34, 0.12], [0.20, 0.10]]);
    p.g.fillStyle = p.vgrad(0.55, -0.66, 0.12, wingA, wingB); p.g.fill();
    p.outline(dark(wingB, 0.3));
    p.strokePath([[0.22, 0.04], [0.90, -0.66]], dark(wingB, 0.3), 0.024);
    p.strokePath([[0.22, 0.05], [0.84, -0.32]], dark(wingB, 0.3), 0.024);
    p.strokePath([[0.22, 0.06], [0.70, -0.10]], dark(wingB, 0.3), 0.024);
    if (cosmic) {
      for (const [x, y] of [[0.56, -0.30], [0.74, -0.46], [0.46, -0.12], [0.70, -0.24], [0.34, -0.20]]) p.sparkle(x, y, 0.03, WHITE, 0.9);
    }
  });
  p.oval(0, 0.47, 0.34, 0.35, light(body1, 0.08), body2, { glow: true, gloss: true });
  p.flatOval(0, 0.50, 0.16, 0.27, belly);
  for (const y of [0.36, 0.48, 0.60, 0.72]) {
    p.strokePath([[-0.16, y], [0, y + 0.05], [0.16, y]], dark(belly, 0.35), 0.016, { a: 0.6 });
  }
  if (cosmic) for (const [x, y] of [[0.24, 0.30], [-0.26, 0.44], [0.22, 0.62]]) p.dot(x, y, 0.014, WHITE, 0.9);
  p.paws(0.78, 0.13, body1, body2);
  p.both(() => {
    p.tube([[0.18, -0.40], [0.30, -0.60], [0.46, -0.78]], [0.11, 0.08, 0.02], horn, mix(horn, body1, 0.5), { glow: true });
    if (cosmic) {
      p.tube([[0.28, -0.58], [0.44, -0.58], [0.56, -0.66]], [0.06, 0.05, 0.015], horn, mix(horn, body1, 0.5));
      p.dot(0.46, -0.78, 0.026, p.sec, 0.8 + 0.2 * p.wave(2));
      p.dot(0.56, -0.66, 0.02, p.sec, 0.8 + 0.2 * p.wave(2, 0.5));
    }
    p.tri(0.38, -0.10, 0.40, 0.06, 0.62, -0.06, p.acc, dark(p.acc, 0.35));
  });
  if (cosmic) {
    p.flame(0, -0.44, 0.34, 0.07, p.acc, p.sec);
    p.both(() => p.flame(0.09, -0.43, 0.26, 0.06, p.pri, p.acc, { lean: 0.3, ph: 0.3 }));
  } else {
    p.tri(-0.06, -0.46, 0.06, -0.46, 0, -0.62, p.acc, dark(p.acc, 0.3));
  }
  p.oval(0, -0.14, 0.42, 0.35, light(body1, 0.14), body1, { glow: true, gloss: true });
  p.flatOval(0, 0.07, 0.19, 0.12, light(belly, 0.1));
  p.dot(-0.07, 0.04, 0.012, body2, 0.9);
  p.dot(0.07, 0.04, 0.012, body2, 0.9);
  p.eye(-0.17, -0.15, 0.085, eyeC, { slit: true, glowy: true });
  p.eye(0.17, -0.15, 0.085, eyeC, { slit: true, glowy: true });
  p.both(() => p.brow(0.17, -0.27, 0.15, -0.5, body2));
  p.mouth(0, 0.11, 0.08, body2);
  p.both(() => p.tri(0.05, 0.13, 0.085, 0.13, 0.067, 0.18, WHITE, WHITE, { bulge: 0, line: false }));
  if (cosmic) {
    p.both(() => {
      p.strokePath([[0.18, 0.08], [0.42, 0.10], [0.52, 0.28]], p.sec, 0.02, { a: 0.9 });
      p.dot(0.52, 0.28, 0.018, p.sec, 0.9);
    });
    p.sparkle(0, -0.31, 0.05, WHITE, 0.95);
  }
}

// ── Genérico (espécie desconhecida): círculo com as cores do pet ───────────
function generic(p) {
  p.oval(0, 0, 0.42, 0.42, p.pri, p.sec, { glow: true });
  p.ring(0.42, p.acc, 0.8, 1.2);
  p.star(0, -0.05, 0.20, 0.09, 5, 0, p.acc, p.pri);
}

// ── Interface pública ──────────────────────────────────────────────────────

/** Desenha o pet num CanvasRenderingContext2D `g`, centralizado, cabendo em
 *  `size` x `size`. opts: { dimmed: boolean, time: number 0..1 }. Nunca lança
 *  para pet desconhecido/nulo nem para contexto inválido. */
export function drawPet(g, pet, size = 96, opts = {}) {
  if (!g || typeof g.save !== 'function' || typeof g.beginPath !== 'function') return;
  const s = Number.isFinite(size) && size > 0 ? size : 96;
  const dimmed = !!opts?.dimmed;
  const t = Number.isFinite(opts?.time) ? Math.min(1, Math.max(0, opts.time)) : 0;
  const p = new Painter(g, s, pet, t, dimmed);
  g.save();
  try {
    g.translate(s / 2, s / 2);
    g.scale(s / 2, s / 2);
    if (dimmed) g.globalAlpha = 0.62;
    background(p);
    const fn = pet && typeof pet.species === 'string' ? DRAW[pet.species] : null;
    try {
      if (fn) fn(p); else generic(p);
    } catch {
      generic(p); // espécie com erro de desenho nunca quebra a página
    }
    frontSparkles(p);
  } finally {
    g.restore();
  }
}

/** Ajusta o canvas para opts.size (default 96, com devicePixelRatio) e
 *  desenha o pet. Canvas nulo ou sem contexto 2d não lança. */
export function renderPetCanvas(canvas, pet, opts = {}) {
  if (!canvas) return;
  const size = Number.isFinite(opts?.size) && opts.size > 0 ? opts.size : 96;
  const dpr = Math.min(typeof window !== 'undefined' && window.devicePixelRatio ? window.devicePixelRatio : 1, 2);
  canvas.width = Math.round(size * dpr);
  canvas.height = Math.round(size * dpr);
  if (canvas.style) {
    canvas.style.width = `${size}px`;
    canvas.style.height = `${size}px`;
  }
  const g = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
  if (!g) return;
  if (typeof g.setTransform === 'function') g.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (typeof g.clearRect === 'function') g.clearRect(0, 0, size, size);
  drawPet(g, pet, size, opts);
}
