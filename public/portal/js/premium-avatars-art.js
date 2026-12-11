// Arte dos avatares animados Premium do portal — PORTE FIEL dos
// CustomPainters de lib/widgets/premium_avatars.dart (os 22 avatares).
//
// Cada função abaixo é a tradução linha a linha do `paint()` do app: mesmas
// constantes, mesmas cores, mesma ordem de desenho, mesmos controladores de
// animação (duração + reverse). Nada de "motivo simplificado".
//
// O app desenha em dp (o avatar tem `size` dp de lado) e várias constantes são
// absolutas (strokeWidth 1.6, raio 2.4, blur 10…). Por isso o canvas do portal
// é desenhado em px lógicos com o MESMO `size` do avatar, e o devicePixelRatio
// entra só na transformação inicial — assim o desenho fica proporcionalmente
// idêntico ao do app em qualquer tamanho.
//
// Módulo ES puro: não toca o DOM na importação (testável em Node).

export const TAU = Math.PI * 2;
const PI = Math.PI;

// ── Controladores (AnimationController do Flutter) ─────────────────────────
/** `..repeat()`: 0→1 em `d` ms, volta a 0. */
export const rep = (ms, d) => (((ms % d) + d) % d) / d;
/** `..repeat(reverse: true)`: 0→1 em `d` ms e 1→0 em `d` ms (período 2d). */
export const rev = (ms, d) => {
  const p = (((ms % (2 * d)) + 2 * d) % (2 * d)) / d;
  return p <= 1 ? p : 2 - p;
};

// ── Cores ──────────────────────────────────────────────────────────────────
const toRgb = (c) => {
  if (Array.isArray(c)) return c;
  const h = String(c).replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
};
/** `Color.withOpacity(o)`: troca o alfa (não multiplica). */
export const op = (c, o = 1) => {
  const [r, g, b] = toRgb(c);
  return `rgba(${r},${g},${b},${Math.min(1, Math.max(0, o))})`;
};
/** `Color.lerp(a, b, t)` (sem alfa) → [r,g,b]. */
export const mix = (a, b, t) => {
  const A = toRgb(a), B = toRgb(b);
  return [0, 1, 2].map((i) => Math.round(A[i] + (B[i] - A[i]) * t));
};
const TRANSPARENT = 'rgba(0,0,0,0)';
const WHITE = '#FFFFFF';
const BLACK = '#000000';
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// ── Pincel estilo Flutter sobre CanvasRenderingContext2D ───────────────────
export class Fx {
  constructor(g, S) {
    this.g = g;
    this.S = S;
    this.cx = S / 2;
    this.cy = S / 2;
    this.r = S / 2;
  }

  // Gradientes. `stops` opcionais (padrão do Flutter: espaçamento uniforme).
  addStops(gr, colors, stops) {
    const n = colors.length;
    colors.forEach((c, i) => gr.addColorStop(stops ? stops[i] : (n === 1 ? 0 : i / (n - 1)), c));
    return gr;
  }
  /** RadialGradient (centro/raio 0.5 do retângulo) sobre Rect.fromCircle(cx,cy,R). */
  radial(cx, cy, R, colors, stops) {
    return this.addStops(this.g.createRadialGradient(cx, cy, 0, cx, cy, Math.max(R, 0.0001)), colors, stops);
  }
  /** LinearGradient entre dois pontos absolutos. */
  linear(x0, y0, x1, y1, colors, stops) {
    return this.addStops(this.g.createLinearGradient(x0, y0, x1, y1), colors, stops);
  }
  /** SweepGradient 0→2π, girado por `rot` (GradientRotation). */
  sweep(cx, cy, rot, colors, stops) {
    return this.addStops(this.g.createConicGradient(rot, cx, cy), colors, stops);
  }

  // Formas preenchidas.
  circle(x, y, rad, fill) {
    const g = this.g;
    g.beginPath(); g.arc(x, y, Math.max(rad, 0), 0, TAU); g.fillStyle = fill; g.fill();
  }
  /** Rect.fromCenter(center, w, h) como oval preenchido. */
  oval(x, y, w, h, fill) {
    const g = this.g;
    g.beginPath(); g.ellipse(x, y, w / 2, h / 2, 0, 0, TAU); g.fillStyle = fill; g.fill();
  }
  ovalStroke(x, y, w, h, color, lw) {
    const g = this.g;
    g.beginPath(); g.ellipse(x, y, w / 2, h / 2, 0, 0, TAU);
    g.strokeStyle = color; g.lineWidth = lw; g.stroke();
  }
  circleStroke(x, y, rad, color, lw) {
    const g = this.g;
    g.beginPath(); g.arc(x, y, Math.max(rad, 0), 0, TAU);
    g.strokeStyle = color; g.lineWidth = lw; g.stroke();
  }
  line(x0, y0, x1, y1, color, lw, cap = 'butt') {
    const g = this.g;
    g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1);
    g.strokeStyle = color; g.lineWidth = lw; g.lineCap = cap; g.stroke();
    g.lineCap = 'butt';
  }
  poly(points, close = true) {
    const g = this.g;
    g.beginPath();
    points.forEach(([x, y], i) => (i === 0 ? g.moveTo(x, y) : g.lineTo(x, y)));
    if (close) g.closePath();
  }
  fill(style) { this.g.fillStyle = style; this.g.fill(); }
  /** Preenche com shader + alfa do Paint.color (no Skia o alfa do `color`
   *  modula o shader). */
  fillA(style, alpha) {
    const g = this.g;
    g.save(); g.globalAlpha = clamp(alpha, 0, 1); g.fillStyle = style; g.fill(); g.restore();
  }
  stroke(style, lw, cap = 'butt', join = 'miter') {
    const g = this.g;
    g.strokeStyle = style; g.lineWidth = lw; g.lineCap = cap; g.lineJoin = join; g.stroke();
    g.lineCap = 'butt'; g.lineJoin = 'miter';
  }
  rrect(x, y, w, h, rad, fill) {
    const g = this.g;
    g.beginPath();
    if (typeof g.roundRect === 'function') g.roundRect(x, y, w, h, rad);
    else g.rect(x, y, w, h);
    g.fillStyle = fill; g.fill();
  }

  /** MaskFilter.blur(BlurStyle.normal, sigma) numa forma de cor sólida.
   *  Usa a sombra do canvas (shadowBlur = 2·sigma), desenhando a forma
   *  deslocada para fora da tela e trazendo só a sombra de volta — funciona em
   *  todos os navegadores (ctx.filter não existe no Safari antigo).
   *  `draw(g)` monta o caminho e chama g.fill()/g.stroke(). */
  blur(sigma, color, draw) {
    const g = this.g;
    const OFF = 6000;
    const m = g.getTransform();
    const scale = Math.hypot(m.a, m.b) || 1;
    g.save();
    g.setTransform(1, 0, 0, 1, OFF, 0);
    g.transform(m.a, m.b, m.c, m.d, m.e, m.f);
    g.shadowColor = color;
    g.shadowBlur = 2 * sigma * scale;
    g.shadowOffsetX = -OFF;
    g.shadowOffsetY = 0;
    g.fillStyle = '#000';
    g.strokeStyle = '#000';
    draw(g);
    g.restore();
  }
  blurCircle(sigma, color, x, y, rad) {
    this.blur(sigma, color, (g) => { g.beginPath(); g.arc(x, y, Math.max(rad, 0), 0, TAU); g.fill(); });
  }
  blurOval(sigma, color, x, y, w, h) {
    this.blur(sigma, color, (g) => { g.beginPath(); g.ellipse(x, y, w / 2, h / 2, 0, 0, TAU); g.fill(); });
  }

  /** Fundo do painter: RadialGradient [c0, c1] sobre Rect.fromCircle(center, r). */
  bg(c0, c1) {
    this.circle(this.cx, this.cy, this.r, this.radial(this.cx, this.cy, this.r, [c0, c1]));
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// PAINTERS — um por avatar, na ordem do catálogo. Assinatura: (f, ms).
// `f` = Fx já com size/centro/raio; `ms` = relógio em milissegundos.
// ═══════════════════════════════════════════════════════════════════════════
export const PAINTERS = {
  // 1) NOVA AURORA — _rotCtrl 5 s repeat, _pulseCtrl 1400 ms reverse
  novaAurora(f, ms) {
    const rotation = rep(ms, 5000), pulse = rev(ms, 1400);
    const { g, cx, cy, r } = f;
    f.bg('#2A0F00', '#000000');
    for (let i = 0; i < 3; i++) {
      const angle = rotation * TAU + (i * PI) / 3;
      g.save(); g.translate(cx, cy); g.rotate(angle);
      f.ovalStroke(0, 0, r * 1.5, r * 0.55, op(mix('#FF6B00', '#FFD54F', i / 3), 0.55 + 0.25 * pulse), 1.6);
      g.restore();
    }
    const coreRadius = r * 0.34 * (0.9 + 0.15 * pulse);
    f.circle(cx, cy, coreRadius, f.radial(cx, cy, coreRadius, [WHITE, '#FFD54F', '#FF6B00'], [0, 0.45, 1]));
    f.blurCircle(10, op('#FF6B00', 0.35 * pulse), cx, cy, coreRadius * 1.5);
    for (let i = 0; i < 8; i++) {
      const a = rotation * TAU * (i % 2 === 0 ? 1 : -1.3) + (i / 8) * TAU;
      const dist = r * 0.62;
      f.circle(cx + Math.cos(a) * dist, cy + Math.sin(a) * dist, 1.6, op(WHITE, 0.6 + 0.4 * pulse));
    }
  },

  // 2) FÊNIX ELÉTRICA — _wingCtrl 3 s reverse, _flickerCtrl 900 ms repeat
  fenixEletrica(f, ms) {
    const wing = rev(ms, 3000), flicker = rep(ms, 900);
    const { g, cx, cy, r } = f;
    f.bg('#2A0800', BLACK);
    const wingSpread = 0.75 + 0.25 * wing;
    for (const side of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        const t = i / 4;
        const baseAngle = side * (PI * 0.18 + t * PI * 0.28);
        const len = r * (0.55 + 0.35 * t) * wingSpread;
        g.beginPath();
        g.moveTo(cx, cy + r * 0.05);
        g.quadraticCurveTo(
          cx + side * len * 0.6, cy - len * 0.35,
          cx + Math.sin(baseAngle) * len * side, cy - Math.cos(baseAngle) * len * 0.7,
        );
        const opacity = clamp((0.35 + 0.5 * ((flicker + t) % 1)) * wingSpread, 0.15, 0.95);
        f.stroke(op(mix('#FFC400', '#FF3D00', t), opacity), 2.2 - t * 1.1, 'round');
      }
    }
    g.beginPath();
    g.moveTo(cx, cy - r * 0.55);
    g.quadraticCurveTo(cx + r * 0.22, cy - r * 0.1, cx, cy + r * 0.5);
    g.quadraticCurveTo(cx - r * 0.22, cy - r * 0.1, cx, cy - r * 0.55);
    f.fill(f.linear(cx, cy - r * 0.6, cx, cy + r * 0.6, [op(WHITE, 0.9), '#FFC400', '#FF3D00']));
    f.blurCircle(12, op('#FF5722', 0.25 + 0.15 * Math.sin(flicker * TAU)), cx, cy, r * 0.5);
  },

  // 3) LOBO ESPECTRAL — _mistCtrl 6 s repeat, _glowCtrl 2200 ms reverse
  loboEspectral(f, ms) {
    const mist = rep(ms, 6000), glow = rev(ms, 2200);
    const { g, cx, cy, r } = f;
    f.bg('#10151A', BLACK);
    for (let i = 0; i < 5; i++) {
      const phase = (mist + i * 0.2) % 1;
      const dy = r * (0.7 - phase * 1.2);
      const opacity = clamp((1 - phase) * 0.18, 0, 0.3);
      f.blurOval(8, op('#90A4AE', opacity), cx + (i % 2 === 0 ? -1 : 1) * r * 0.2, cy + dy, r * 0.9, r * 0.35);
    }
    const s = r * 0.85;
    const head = [
      [cx, cy - s * 0.55], [cx - s * 0.42, cy - s * 0.7], [cx - s * 0.28, cy - s * 0.15],
      [cx - s * 0.5, cy + s * 0.1], [cx - s * 0.32, cy + s * 0.55], [cx, cy + s * 0.68],
      [cx + s * 0.32, cy + s * 0.55], [cx + s * 0.5, cy + s * 0.1], [cx + s * 0.28, cy - s * 0.15],
      [cx + s * 0.42, cy - s * 0.7],
    ];
    f.poly(head);
    f.fill(f.linear(cx, cy - s, cx, cy + s, [op('#546E7A', 0.9), op('#263238', 0.95)]));
    f.poly(head);
    f.stroke(op('#CFD8DC', 0.4), 1.2);
    const eyeGlow = 0.6 + 0.4 * glow;
    f.blurCircle(2, op('#64FFDA', eyeGlow), cx - s * 0.16, cy - s * 0.05, 2.4);
    f.blurCircle(2, op('#64FFDA', eyeGlow), cx + s * 0.16, cy - s * 0.05, 2.4);
  },

  // 4) CRISTAL QUÂNTICO — _rotCtrl 7 s repeat, _shimmerCtrl 1800 ms reverse
  cristalQuantico(f, ms) {
    const rotation = rep(ms, 7000), shimmer = rev(ms, 1800);
    const { cx, cy, r } = f;
    f.bg('#0A1A2A', BLACK);
    const scaleX = clamp(Math.abs(Math.cos(rotation * TAU)), 0.35, 1);
    const crystalR = r * 0.62;
    const pts = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU - PI / 2;
      pts.push([cx + Math.cos(a) * crystalR * scaleX, cy + Math.sin(a) * crystalR]);
    }
    f.poly(pts);
    f.fill(f.linear(cx - crystalR, cy - crystalR, cx + crystalR, cy + crystalR,
      [op('#00E5FF', 0.55 + 0.25 * shimmer), op('#7C4DFF', 0.55 + 0.25 * shimmer)]));
    for (const [px, py] of pts) f.line(cx, cy, px, py, op(WHITE, 0.5), 1.0);
    f.poly(pts);
    f.stroke(op(WHITE, 0.7), 1.4);
    const sa = shimmer * TAU;
    f.blurCircle(3, op(WHITE, 0.85), cx + Math.cos(sa) * crystalR * 0.5 * scaleX, cy + Math.sin(sa) * crystalR * 0.5, 2.6);
  },

  // 5) ÁGUIA SOLAR — _flapCtrl 2400 ms reverse, _sunCtrl 4 s repeat
  aguiaSolar(f, ms) {
    const flap = rev(ms, 2400), sunT = rep(ms, 4000);
    const { g, cx, cy, r } = f;
    f.bg('#2A1400', BLACK);
    const sunPulse = 0.85 + 0.15 * Math.sin(sunT * TAU);
    f.circle(cx, cy, r * 0.75 * sunPulse,
      f.radial(cx, cy, r * 0.9, [op('#FFD740', 0.9), op('#FF6D00', 0.4), TRANSPARENT]));
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU + sunT * PI * 0.5;
      f.line(cx + Math.cos(a) * r * 0.7, cy + Math.sin(a) * r * 0.7,
        cx + Math.cos(a) * r * 0.92, cy + Math.sin(a) * r * 0.92, op('#FFD740', 0.35), 1.2);
    }
    const wingLift = Math.sin(flap * PI) * r * 0.3;
    const eagle = op(BLACK, 0.82);
    g.beginPath();
    g.moveTo(cx, cy - r * 0.3);
    g.quadraticCurveTo(cx + r * 0.08, cy, cx, cy + r * 0.45);
    g.quadraticCurveTo(cx - r * 0.08, cy, cx, cy - r * 0.3);
    f.fill(eagle);
    for (const side of [-1, 1]) {
      g.beginPath();
      g.moveTo(cx, cy - r * 0.05);
      g.quadraticCurveTo(cx + side * r * 0.55, cy - r * 0.1 - wingLift, cx + side * r * 0.9, cy - wingLift * 0.5);
      g.quadraticCurveTo(cx + side * r * 0.5, cy + r * 0.15, cx, cy + r * 0.1);
      g.closePath();
      f.fill(eagle);
    }
  },

  // 6) SERPENTE AURORA — _flowCtrl 4 s repeat
  serpenteAurora(f, ms) {
    const flow = rep(ms, 4000);
    const { g, cx, cy, r } = f;
    f.bg('#04201C', BLACK);
    const segments = 60;
    const buildRibbon = () => {
      g.beginPath();
      for (let i = 0; i <= segments; i++) {
        const t = i / segments;
        const angle = t * 4 * PI + flow * TAU;
        const radius = r * 0.15 + t * r * 0.68;
        const x = cx + Math.cos(angle) * radius, y = cy + Math.sin(angle) * radius * 0.92;
        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
    };
    buildRibbon();
    f.stroke(f.sweep(cx, cy, flow * TAU, ['#00BFA5', '#00E5FF', '#7C4DFF', '#00BFA5']), 4, 'round');
    f.blur(4, op('#64FFDA', 0.18), () => { buildRibbon(); g.lineWidth = 8; g.lineCap = 'round'; g.stroke(); g.lineCap = 'butt'; });
    const ha = 4 * PI + flow * TAU;
    const hx = cx + Math.cos(ha) * r * 0.83, hy = cy + Math.sin(ha) * r * 0.83 * 0.92;
    f.circle(hx, hy, 3.2, op(WHITE, 0.9));
    f.blurCircle(5, op('#64FFDA', 0.6), hx, hy, 5.5);
  },

  // 7) FÊNIX CELESTIAL — _riseCtrl 5 s repeat, _wingCtrl 2000 ms reverse
  fenixCelestial(f, ms) {
    const rise = rep(ms, 5000), wing = rev(ms, 2000);
    const { g, cx, cy, r } = f;
    f.bg('#1A1A2E', BLACK);
    for (let i = 0; i < 10; i++) {
      const t = (rise + i / 10) % 1;
      const angle = (i * PI) / 5;
      const dy = r * (0.75 - t * 1.5);
      const dx = Math.sin(angle + t * 2) * r * 0.55;
      const opacity = clamp((1 - t) * 0.6, 0, 0.6);
      f.blurOval(1.5, op(mix('#FFD700', WHITE, t), opacity), cx + dx, cy + dy, 3.2, 10);
    }
    const wingSpread = 0.8 + 0.2 * wing;
    for (const side of [-1, 1]) {
      g.beginPath();
      g.moveTo(cx, cy + r * 0.1);
      g.quadraticCurveTo(cx + side * r * 0.75 * wingSpread, cy - r * 0.5, cx + side * r * 0.95 * wingSpread, cy - r * 0.05);
      g.quadraticCurveTo(cx + side * r * 0.55, cy + r * 0.25, cx, cy + r * 0.15);
      g.closePath();
      f.fill(f.linear(cx, cy + r, cx, cy - r, [op('#FFD700', 0.85), op(WHITE, 0.95)]));
    }
    f.circle(cx, cy, r * 0.32, f.radial(cx, cy, r * 0.4, [WHITE, '#FFD700', TRANSPARENT], [0, 0.5, 1]));
    f.circle(cx, cy - r * 0.28, r * 0.1, '#FFD700');
  },

  // 8) DRAGÃO ÔNIX — _smokeCtrl 6 s repeat, _pulseCtrl 1600 ms reverse
  dragaoOnix(f, ms) {
    const smoke = rep(ms, 6000), pulse = rev(ms, 1600);
    const { g, cx, cy, r } = f;
    f.bg('#1A0033', BLACK);
    for (let i = 0; i < 4; i++) {
      const t = (smoke + i * 0.25) % 1;
      const dy = r * (0.6 - t * 1.1);
      f.blurOval(9, op('#9C27B0', (1 - t) * 0.22), cx + (i % 2 === 0 ? -1 : 1) * r * 0.25, cy + dy, r * 0.7, r * 0.3);
    }
    const s = r * 0.82;
    f.poly([
      [cx, cy - s * 0.6], [cx - s * 0.5, cy - s * 0.25], [cx - s * 0.55, cy + s * 0.15],
      [cx - s * 0.2, cy + s * 0.65], [cx, cy + s * 0.45], [cx + s * 0.2, cy + s * 0.65],
      [cx + s * 0.55, cy + s * 0.15], [cx + s * 0.5, cy - s * 0.25],
    ]);
    f.fill(f.linear(cx, cy - s, cx, cy + s, ['#2A0845', BLACK]));
    f.line(cx - s * 0.3, cy - s * 0.45, cx - s * 0.55, cy - s * 0.85, op('#D500F9', 0.8), 2.2, 'round');
    f.line(cx + s * 0.3, cy - s * 0.45, cx + s * 0.55, cy - s * 0.85, op('#D500F9', 0.8), 2.2, 'round');
    for (let i = 1; i < 4; i++) {
      f.line(cx - s * 0.35 + i * s * 0.1, cy - s * 0.1 + i * s * 0.05,
        cx - s * 0.1 + i * s * 0.1, cy + s * 0.5, op('#D500F9', 0.35), 1.0);
    }
    const eyeGlow = 0.55 + 0.45 * pulse;
    f.blurCircle(2.5, op('#D500F9', eyeGlow), cx - s * 0.18, cy - s * 0.02, 3.0);
    f.blurCircle(2.5, op('#D500F9', eyeGlow), cx + s * 0.18, cy - s * 0.02, 3.0);
  },

  // 9) COROA IMPERIAL — _rotCtrl 6 s repeat, _glowCtrl 1800 ms reverse
  coroaImperial(f, ms) {
    const rotation = rep(ms, 6000), glow = rev(ms, 1800);
    const { g, cx, cy, r } = f;
    f.bg('#2A1050', BLACK);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU + rotation * PI * 0.4;
      f.line(cx + Math.cos(a) * r * 0.55, cy + Math.sin(a) * r * 0.55,
        cx + Math.cos(a) * r * 0.9, cy + Math.sin(a) * r * 0.9, op('#FFD700', 0.25), 1.4);
    }
    const s = r * 0.62;
    const basePaint = f.linear(cx - s, cy, cx + s, cy, ['#FFD700', '#B8860B']);
    f.rrect(cx - (s * 1.7) / 2, cy + s * 0.55 - (s * 0.35) / 2, s * 1.7, s * 0.35, 3, basePaint);
    g.beginPath();
    const spikes = 5;
    for (let i = 0; i < spikes; i++) {
      const t = i / (spikes - 1);
      const x = cx - s * 0.85 + t * s * 1.7;
      const peakY = cy + s * 0.35 - (i % 2 === 1 ? s * 0.75 : s * 0.5) * (0.85 + 0.15 * Math.sin(rotation * TAU + i));
      if (i === 0) g.moveTo(x, cy + s * 0.35);
      g.lineTo(x, peakY);
      g.lineTo(x + (s * 1.7 / (spikes - 1)) / 2, cy + s * 0.35);
    }
    f.fill(basePaint);
    const jewelPulse = 0.85 + 0.15 * glow;
    const jx = cx, jy = cy - s * 0.05;
    f.circle(jx, jy, s * 0.22 * jewelPulse, f.radial(jx, jy, s * 0.3, [WHITE, '#E040FB', '#4A148C']));
    f.blurCircle(8, op('#E040FB', 0.4 * glow), jx, jy, s * 0.35);
    for (let i = 0; i < spikes; i++) {
      const t = i / (spikes - 1);
      f.circle(cx - s * 0.85 + t * s * 1.7, cy + s * 0.35, 2.2, '#4A148C');
    }
  },

  // 10) TIGRE NEON — _pulseCtrl 1100 ms reverse, _scanCtrl 3 s repeat
  tigreNeon(f, ms) {
    const pulse = rev(ms, 1100), scan = rep(ms, 3000);
    const { g, cx, cy, r } = f;
    f.bg('#0D0221', BLACK);
    const s = r * 0.85;
    const face = [
      [cx, cy - s * 0.6], [cx - s * 0.55, cy - s * 0.35], [cx - s * 0.6, cy + s * 0.1],
      [cx - s * 0.3, cy + s * 0.6], [cx, cy + s * 0.4], [cx + s * 0.3, cy + s * 0.6],
      [cx + s * 0.6, cy + s * 0.1], [cx + s * 0.55, cy - s * 0.35],
    ];
    f.poly(face); f.fill('#0A0014');
    f.poly(face); f.stroke(op('#FF1744', 0.6 + 0.35 * pulse), 1.8);
    const stripeColors = ['#00E5FF', '#FF1744'];
    for (let i = 0; i < 6; i++) {
      const t = i / 5;
      const y = cy - s * 0.4 + t * s * 0.9;
      f.line(cx - s * 0.4 + t * s * 0.15, y - s * 0.06, cx + s * 0.4 - t * s * 0.15, y + s * 0.06,
        op(stripeColors[i % 2], 0.55 + 0.4 * ((scan + t) % 1 < 0.5 ? 1 : 0.3)), 2.0, 'round');
    }
    const scanY = cy - s * 0.55 + (scan % 1) * s * 1.1;
    const sx = cx - s * 0.6, sw = s * 1.2;
    g.fillStyle = f.linear(sx, 0, sx + sw, 0, [TRANSPARENT, op('#00E5FF', 0.5), TRANSPARENT]);
    g.fillRect(sx, scanY - 3, sw, 6);
    f.blurCircle(2, op('#00E5FF', 0.7 + 0.3 * pulse), cx - s * 0.2, cy - s * 0.05, 2.8);
    f.blurCircle(2, op('#00E5FF', 0.7 + 0.3 * pulse), cx + s * 0.2, cy - s * 0.05, 2.8);
    f.circle(cx, cy + s * 0.28, 2.4, op('#FF1744', 0.75 + 0.25 * pulse));
  },

  // 11) RAINHA DO GELO — _spinCtrl 8 s repeat, _shimmerCtrl 2000 ms reverse
  rainhaGelo(f, ms) {
    const spin = rep(ms, 8000), shimmer = rev(ms, 2000);
    const { g, cx, cy, r } = f;
    f.bg('#0A2A40', '#001220');
    const flakeColor = op(WHITE, 0.5 + 0.3 * shimmer);
    for (let i = 0; i < 4; i++) {
      const a = spin * TAU + (i * PI) / 2;
      const R = 5.5;
      g.save();
      g.translate(cx + Math.cos(a) * r * 0.78, cy + Math.sin(a) * r * 0.78);
      g.rotate(a);
      for (let k = 0; k < 6; k++) {
        g.save();
        g.rotate((k * PI) / 3);
        f.line(0, 0, 0, -R, flakeColor, 1.0);
        f.line(0, -R * 0.6, R * 0.25, -R * 0.8, flakeColor, 1.0);
        f.line(0, -R * 0.6, -R * 0.25, -R * 0.8, flakeColor, 1.0);
        g.restore();
      }
      g.restore();
    }
    const s = r * 0.6;
    f.poly([[cx, cy - s], [cx + s * 0.65, cy - s * 0.15], [cx, cy + s * 0.9], [cx - s * 0.65, cy - s * 0.15]]);
    f.fill(f.linear(cx, cy - s, cx, cy + s, [op(WHITE, 0.95), '#81D4FA', '#01579B']));
    f.line(cx, cy - s, cx, cy + s * 0.9, op(WHITE, 0.6), 1.0);
    f.line(cx - s * 0.65, cy - s * 0.15, cx + s * 0.65, cy - s * 0.15, op(WHITE, 0.6), 1.0);
    for (let i = -1; i <= 1; i++) f.circle(cx + i * s * 0.28, cy - s * 1.05, 2.2, op(WHITE, 0.9));
    f.blurCircle(10, op('#80DEEA', 0.3 + 0.2 * shimmer), cx, cy, s * 0.5);
  },

  // 12) PANTERA MÍSTICA — _mistCtrl 7 s repeat, _glowCtrl 1500 ms reverse
  panteraMistica(f, ms) {
    const mist = rep(ms, 7000), glow = rev(ms, 1500);
    const { g, cx, cy, r } = f;
    f.bg('#14002B', BLACK);
    for (let i = 0; i < 4; i++) {
      const phase = (mist + i * 0.25) % 1;
      const angle = phase * TAU;
      f.blurOval(10, op('#7C4DFF', (1 - phase) * 0.2), cx + Math.cos(angle) * r * 0.4, cy + Math.sin(angle) * r * 0.4, r * 0.7, r * 0.3);
    }
    const s = r * 0.82;
    const headPath = () => {
      g.beginPath();
      g.moveTo(cx, cy - s * 0.5);
      g.quadraticCurveTo(cx - s * 0.5, cy - s * 0.45, cx - s * 0.55, cy - s * 0.05);
      g.quadraticCurveTo(cx - s * 0.6, cy + s * 0.3, cx - s * 0.3, cy + s * 0.6);
      g.lineTo(cx, cy + s * 0.7);
      g.lineTo(cx + s * 0.3, cy + s * 0.6);
      g.quadraticCurveTo(cx + s * 0.6, cy + s * 0.3, cx + s * 0.55, cy - s * 0.05);
      g.quadraticCurveTo(cx + s * 0.5, cy - s * 0.45, cx, cy - s * 0.5);
      g.closePath();
    };
    const sil = f.linear(cx, cy - s, cx, cy + s, ['#1A0033', BLACK]);
    f.poly([[cx - s * 0.35, cy - s * 0.4], [cx - s * 0.5, cy - s * 0.78], [cx - s * 0.12, cy - s * 0.5]]); f.fill(sil);
    f.poly([[cx + s * 0.35, cy - s * 0.4], [cx + s * 0.5, cy - s * 0.78], [cx + s * 0.12, cy - s * 0.5]]); f.fill(sil);
    headPath(); f.fill(sil);
    headPath(); f.stroke(op('#7C4DFF', 0.4), 1.0);
    const eyeGlow = 0.6 + 0.4 * glow;
    f.blurOval(2.2, op('#B388FF', eyeGlow), cx - s * 0.18, cy - s * 0.02, 6, 3.4);
    f.blurOval(2.2, op('#B388FF', eyeGlow), cx + s * 0.18, cy - s * 0.02, 6, 3.4);
  },

  // 13) FÊNIX OURO ROSA — _wingCtrl 2600 ms reverse, _shineCtrl 3 s repeat
  fenixOuroRosa(f, ms) {
    const wing = rev(ms, 2600), shine = rep(ms, 3000);
    const { g, cx, cy, r } = f;
    f.bg('#2E1A22', '#120A0D');
    const wingLift = 0.75 + 0.25 * wing;
    for (const side of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        const t = i / 5;
        const len = r * (0.5 + 0.4 * t) * wingLift;
        const baseAngle = side * (PI * 0.12 + t * PI * 0.3);
        g.beginPath();
        g.moveTo(cx, cy + r * 0.05);
        g.quadraticCurveTo(cx + side * len * 0.55, cy - len * 0.3,
          cx + Math.sin(baseAngle) * len * side, cy - Math.cos(baseAngle) * len * 0.65);
        const shimmerPhase = (shine + t + (side > 0 ? 0.5 : 0)) % 1;
        f.stroke(op(mix('#F8BBD0', '#EEA6A0', shimmerPhase), 0.55 + 0.35 * wingLift), 2.4 - t * 1.2, 'round');
      }
    }
    g.beginPath();
    g.moveTo(cx, cy - r * 0.5);
    g.quadraticCurveTo(cx + r * 0.2, cy - r * 0.05, cx, cy + r * 0.48);
    g.quadraticCurveTo(cx - r * 0.2, cy - r * 0.05, cx, cy - r * 0.5);
    f.fill(f.linear(cx, cy - r * 0.55, cx, cy + r * 0.55, [WHITE, '#F8BBD0', '#EEA6A0']));
    const shinePos = -r * 0.4 + (shine % 1) * r * 0.8;
    f.blurCircle(4, op(WHITE, 0.5), cx, cy + shinePos, 3);
  },

  // 14) GOLEM DE MAGMA — _pulseCtrl 1700 ms reverse, _emberCtrl 4 s repeat
  golemMagma(f, ms) {
    const pulse = rev(ms, 1700), ember = rep(ms, 4000);
    const { g, cx, cy, r } = f;
    f.bg('#1A0500', BLACK);
    const s = r * 0.85;
    const rock = [
      [cx - s * 0.3, cy - s * 0.75], [cx + s * 0.35, cy - s * 0.6], [cx + s * 0.6, cy - s * 0.1],
      [cx + s * 0.45, cy + s * 0.5], [cx, cy + s * 0.75], [cx - s * 0.5, cy + s * 0.45], [cx - s * 0.6, cy - s * 0.15],
    ];
    f.poly(rock);
    f.fill(f.linear(cx - s, cy - s, cx + s, cy + s, ['#2B1810', '#120704']));
    f.poly(rock); f.stroke(op('#FF6E40', 0.3), 1.2);
    const crackGlow = 0.5 + 0.5 * pulse;
    const crackColor = op(mix('#FF3D00', '#FFD54F', pulse), crackGlow);
    f.poly([[cx, cy - s * 0.6], [cx - s * 0.1, cy - s * 0.2], [cx + s * 0.15, cy], [cx - s * 0.05, cy + s * 0.35], [cx + s * 0.1, cy + s * 0.65]], false);
    f.stroke(crackColor, 1.8, 'round');
    f.poly([[cx - s * 0.45, cy - s * 0.1], [cx - s * 0.2, cy + s * 0.05], [cx - s * 0.3, cy + s * 0.35]], false);
    f.stroke(crackColor, 1.8, 'round');
    f.poly([[cx + s * 0.3, cy - s * 0.3], [cx + s * 0.2, cy], [cx + s * 0.35, cy + s * 0.25]], false);
    f.stroke(crackColor, 1.8, 'round');
    f.blurCircle(14, op('#FF3D00', 0.15 * crackGlow), cx, cy, s * 0.5);
    for (let i = 0; i < 5; i++) {
      const t = (ember + i * 0.2) % 1;
      const dx = Math.sin(i * 2.1 + t * 6) * s * 0.35;
      const dy = s * (0.6 - t * 1.3);
      f.circle(cx + dx, cy + dy, 1.4, op('#FFAB40', (1 - t) * 0.8));
    }
    const eye = op(mix('#FF3D00', '#FFD54F', pulse), 0.9);
    f.blurCircle(2, eye, cx - s * 0.16, cy - s * 0.15, 2.6);
    f.blurCircle(2, eye, cx + s * 0.16, cy - s * 0.15, 2.6);
  },

  // 15) DEUSA ESTELAR — _rotCtrl 10 s repeat, _twinkleCtrl 1300 ms reverse
  deusaEstelar(f, ms) {
    const rotation = rep(ms, 10000), twinkle = rev(ms, 1300);
    const { g, cx, cy, r } = f;
    f.bg('#1A237E', '#05061A');
    const s = r * 0.78;
    const sil = () => {
      g.beginPath();
      g.moveTo(cx, cy - s * 0.85);
      g.quadraticCurveTo(cx + s * 0.22, cy - s * 0.6, cx + s * 0.15, cy - s * 0.35);
      g.quadraticCurveTo(cx + s * 0.5, cy - s * 0.1, cx + s * 0.35, cy + s * 0.4);
      g.quadraticCurveTo(cx + s * 0.15, cy + s * 0.85, cx, cy + s);
      g.quadraticCurveTo(cx - s * 0.15, cy + s * 0.85, cx - s * 0.35, cy + s * 0.4);
      g.quadraticCurveTo(cx - s * 0.5, cy - s * 0.1, cx - s * 0.15, cy - s * 0.35);
      g.quadraticCurveTo(cx - s * 0.22, cy - s * 0.6, cx, cy - s * 0.85);
      g.closePath();
    };
    sil(); f.fill(f.linear(cx, cy - s, cx, cy + s, [op('#3949AB', 0.55), op('#0D1240', 0.85)]));
    sil(); f.stroke(op('#9FA8FF', 0.5), 1.0);
    const offs = [[-0.12, -0.55], [0.14, -0.4], [-0.22, -0.1], [0.2, 0.05], [0.0, 0.25], [-0.15, 0.45], [0.22, 0.5]];
    const pts = offs.map(([ox, oy], i) => {
      const wobble = Math.sin(rotation * TAU + i) * 0.015;
      return [cx + (ox + wobble) * s, cy + oy * s];
    });
    for (let i = 0; i < pts.length - 1; i++) f.line(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], op('#9FA8FF', 0.35), 0.6);
    for (let i = 0; i < pts.length; i++) {
      const tw = 0.5 + 0.5 * Math.sin(twinkle * TAU + i * 1.3);
      f.blurCircle(1.5, op(WHITE, 0.5 + 0.5 * tw), pts[i][0], pts[i][1], 1.6 + tw * 0.8);
    }
    f.blurCircle(3, op('#E0E0FF', 0.5 + 0.3 * twinkle), cx, cy - s * 0.85, 3.0);
  },

  // 16) LEÃO DOURADO REAL — _flameCtrl 4 s repeat, _glowCtrl 1600 ms reverse
  leaoDouradoReal(f, ms) {
    const flame = rep(ms, 4000), glow = rev(ms, 1600);
    const { g, cx, cy, r } = f;
    f.bg('#3A1F00', BLACK);
    const strands = 16;
    for (let i = 0; i < strands; i++) {
      const baseAngle = (i / strands) * TAU;
      const flicker = 0.8 + 0.2 * Math.sin(flame * TAU + i * 0.7);
      const innerR = r * 0.42;
      const outerR = r * (0.75 + 0.12 * Math.sin(flame * TAU * 1.3 + i));
      f.poly([
        [cx + Math.cos(baseAngle - 0.09) * innerR, cy + Math.sin(baseAngle - 0.09) * innerR],
        [cx + Math.cos(baseAngle) * outerR, cy + Math.sin(baseAngle) * outerR],
        [cx + Math.cos(baseAngle + 0.09) * innerR, cy + Math.sin(baseAngle + 0.09) * innerR],
      ]);
      f.fill(f.linear(cx, cy, cx + outerR, cy, ['#8D4E00', mix('#FFB300', '#FFD54F', flicker)].map((c) => (Array.isArray(c) ? op(c, 1) : c))));
    }
    f.circle(cx, cy, r * 0.4, f.radial(cx, cy, r * 0.42, ['#FFD54F', '#C77800']));
    f.oval(cx, cy + r * 0.14, r * 0.3, r * 0.22, '#FFF3E0');
    f.poly([[cx - r * 0.05, cy + r * 0.08], [cx + r * 0.05, cy + r * 0.08], [cx, cy + r * 0.14]]); f.fill('#3E2200');
    const eyeGlow = 0.6 + 0.4 * glow;
    f.oval(cx - r * 0.15, cy - r * 0.02, 7, 4.2, op('#3E2200', 0.9));
    f.oval(cx + r * 0.15, cy - r * 0.02, 7, 4.2, op('#3E2200', 0.9));
    f.blurCircle(1.5, op('#FFECB3', eyeGlow), cx - r * 0.15, cy - r * 0.02, 1.6);
    f.blurCircle(1.5, op('#FFECB3', eyeGlow), cx + r * 0.15, cy - r * 0.02, 1.6);
    f.poly([[cx - r * 0.06, cy - r * 0.22], [cx - r * 0.03, cy - r * 0.3], [cx, cy - r * 0.24], [cx + r * 0.03, cy - r * 0.3], [cx + r * 0.06, cy - r * 0.22]]);
    f.fill('#FFF3E0');
  },

  // 17) ORQUÍDEA LUNAR — _bloomCtrl 3200 ms reverse, _glowCtrl 4 s repeat
  orquideaLunar(f, ms) {
    const bloom = rev(ms, 3200), glow = rep(ms, 4000);
    const { g, cx, cy, r } = f;
    f.bg('#2A1A38', '#0F0A14');
    const openness = 0.7 + 0.3 * bloom;
    const petalCount = 5;
    for (let i = 0; i < petalCount; i++) {
      const angle = (i / petalCount) * TAU;
      const len = r * 0.62 * openness;
      const spread = (PI / petalCount) * 0.75;
      g.beginPath();
      g.moveTo(cx, cy);
      g.quadraticCurveTo(cx + Math.cos(angle - spread) * len * 0.55, cy + Math.sin(angle - spread) * len * 0.55,
        cx + Math.cos(angle) * len, cy + Math.sin(angle) * len);
      g.quadraticCurveTo(cx + Math.cos(angle + spread) * len * 0.55, cy + Math.sin(angle + spread) * len * 0.55, cx, cy);
      f.fill(f.linear(cx, cy, cx + Math.cos(angle) * len, cy + Math.sin(angle) * len, ['#CE93D8', '#4A148C']));
    }
    const glowRadius = r * (0.14 + 0.05 * Math.sin(glow * TAU));
    f.circle(cx, cy, glowRadius, f.radial(cx, cy, glowRadius * 2, [WHITE, op('#E1BEE7', 0.2)]));
    for (let i = 0; i < 6; i++) {
      const a = glow * TAU + (i * PI) / 3;
      f.circle(cx + Math.cos(a) * r * 0.75, cy + Math.sin(a) * r * 0.75, 1.4, op(WHITE, 0.5));
    }
  },

  // 18) BORBOLETA DE CRISTAL — _wingCtrl 1400 ms reverse, _shimmerCtrl 3 s repeat
  borboletaCristal(f, ms) {
    const wing = rev(ms, 1400), shimmer = rep(ms, 3000);
    const { g, cx, cy, r } = f;
    f.bg('#14262B', '#0A1114');
    const flap = 0.35 + 0.65 * wing;
    for (const side of [-1, 1]) {
      const ux = cx + side * r * 0.85 * flap, uy = cy - r * 0.45;
      g.beginPath();
      g.moveTo(cx, cy - r * 0.1);
      g.quadraticCurveTo(cx + side * r * 0.5, cy - r * 0.75, ux, uy);
      g.quadraticCurveTo(cx + side * r * 0.35, cy - r * 0.15, cx, cy - r * 0.1);
      f.fillA(f.linear(cx - r, 0, cx + r, 0, ['#80DEEA', '#F48FB1']), 0.75 * flap + 0.15);
      const lx = cx + side * r * 0.55 * flap, ly = cy + r * 0.55;
      g.beginPath();
      g.moveTo(cx, cy);
      g.quadraticCurveTo(cx + side * r * 0.4, cy + r * 0.4, lx, ly);
      g.quadraticCurveTo(cx + side * r * 0.2, cy + r * 0.1, cx, cy);
      f.fillA(f.linear(cx - r, 0, cx + r, 0, ['#F48FB1', '#80DEEA']), 0.6 * flap + 0.15);
      const veinPhase = (shimmer + (side > 0 ? 0.5 : 0)) % 1;
      f.line(cx, cy - r * 0.1, ux, uy, op(WHITE, 0.3 + 0.3 * veinPhase), 0.8);
    }
    f.oval(cx, cy, r * 0.1, r * 0.9, '#37474F');
  },

  // 19) FLOR DE CEREJEIRA — _driftCtrl 6 s repeat
  florCerejeira(f, ms) {
    const drift = rep(ms, 6000);
    const { g, cx, cy, r } = f;
    f.bg('#2E1520', '#120A0E');
    // _drawBlossom(center, r*0.65, drift*2π)
    {
      const scale = r * 0.65, rot = drift * TAU;
      for (let i = 0; i < 5; i++) {
        const angle = rot + (i / 5) * TAU;
        g.save();
        g.translate(cx + Math.cos(angle) * scale * 0.5, cy + Math.sin(angle) * scale * 0.5);
        g.rotate(angle);
        f.oval(0, 0, scale * 0.55, scale * 0.35, op('#F06292', 0.85));
        g.restore();
      }
      f.circle(cx, cy, scale * 0.18, '#FFF0F3');
    }
    for (let i = 0; i < 7; i++) {
      const t = (drift + i / 7) % 1;
      const angle = t * TAU * 1.6;
      const dist = r * (0.35 + 0.55 * t);
      const petalScale = r * (0.16 - 0.06 * t);
      g.save();
      g.translate(cx + Math.cos(angle) * dist, cy + Math.sin(angle) * dist);
      g.rotate(angle * 1.3);
      f.oval(0, 0, petalScale, petalScale * 0.6, op('#FFCDD2', 0.8 * (1 - t) + 0.15));
      g.restore();
    }
  },

  // 20) CORAÇÃO AURORA — _pulseCtrl 1100 ms reverse, _hueCtrl 5 s repeat
  coracaoAurora(f, ms) {
    const pulse = rev(ms, 1100), hue = rep(ms, 5000);
    const { g, cx, cy, r } = f;
    f.bg('#2A1A24', '#120A10');
    const beat = 0.85 + 0.15 * pulse;
    const hx = cx, hy = cy + r * 0.05, s = r * 0.62 * beat;
    g.beginPath();
    g.moveTo(hx, hy + s * 0.35);
    g.bezierCurveTo(hx - s * 0.9, hy - s * 0.35, hx - s * 0.35, hy - s * 0.95, hx, hy - s * 0.4);
    g.bezierCurveTo(hx + s * 0.35, hy - s * 0.95, hx + s * 0.9, hy - s * 0.35, hx, hy + s * 0.35);
    g.closePath();
    const colorA = mix('#F8BBD0', '#CE93D8', (Math.sin(hue * TAU) + 1) / 2);
    f.fill(f.linear(cx, cy - r * 0.65, cx, cy + r * 0.65, [WHITE, op(colorA, 1)]));
    f.blurCircle(12, op(colorA, 0.25 * beat), cx, cy, r * 0.7 * beat);
    for (let i = 0; i < 5; i++) {
      const a = hue * TAU + i * (TAU / 5);
      f.circle(cx + Math.cos(a) * r * 0.82, cy + Math.sin(a) * r * 0.82, 1.6, op(WHITE, 0.6));
    }
  },

  // 21) PENA DE CISNE — _floatCtrl 4 s reverse
  penaCisne(f, ms) {
    const float = rev(ms, 4000);
    const { g, cx, cy, r } = f;
    f.bg('#1A2630', '#0A1014');
    const bob = Math.sin(float * TAU) * r * 0.06;
    const tilt = Math.sin(float * TAU) * 0.15;
    g.save();
    g.translate(cx, cy + bob);
    g.rotate(tilt);
    f.line(0, -r * 0.7, 0, r * 0.6, '#B3E5FC', 1.5);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 10; i++) {
        const t = i / 9;
        const y = -r * 0.65 + t * r * 1.2;
        const len = r * 0.45 * Math.sin(t * PI);
        f.line(0, y, side * len, y + len * 0.3, op(WHITE, 0.75 - t * 0.3), 1.2, 'round');
      }
    }
    g.restore();
    f.blurCircle(10, op('#E1F5FE', 0.18), cx, cy + r * 0.5, r * 0.5);
  },

  // 22) JARDIM ZAFIRA — _cycleCtrl 4 s repeat
  jardimZafira(f, ms) {
    const cycle = rep(ms, 4000);
    const { g, cx, cy, r } = f;
    f.bg('#122238', '#080E18');
    const positions = [[cx, cy - r * 0.32], [cx - r * 0.42, cy + r * 0.18], [cx + r * 0.42, cy + r * 0.18], [cx, cy + r * 0.5]];
    positions.forEach(([px, py], i) => {
      const phase = (cycle + i * 0.25) % 1;
      const bloomT = (Math.sin(phase * TAU) + 1) / 2;
      g.save();
      g.translate(px, py);
      g.scale(r / 60, r / 60);
      const scale = 0.3 + 0.7 * bloomT;
      for (let k = 0; k < 6; k++) {
        const angle = (k / 6) * TAU;
        g.save();
        g.translate(Math.cos(angle) * scale * 6, Math.sin(angle) * scale * 6);
        g.rotate(angle);
        f.oval(0, 0, scale * 9, scale * 5, op('#64B5F6', 0.4 + 0.5 * bloomT));
        g.restore();
      }
      f.circle(0, 0, scale * 3, '#E3F2FD');
      g.restore();
    });
  },
};

/** Desenha UM avatar Premium (por id, ex.: 'novaAurora') num contexto 2D já
 *  com a escala do devicePixelRatio aplicada, em `size` px lógicos. Igual ao
 *  `ClipOval(Container(0xFF0A0A0A, CustomPaint))` do app (_circleShell). */
export function paintPremiumAvatar(g, id, size, ms = 0) {
  const painter = PAINTERS[id];
  if (!painter) return false;
  g.save();
  g.beginPath(); g.arc(size / 2, size / 2, size / 2, 0, TAU); g.clip();
  g.fillStyle = '#0A0A0A'; g.fillRect(0, 0, size, size);
  painter(new Fx(g, size), ms);
  g.restore();
  return true;
}