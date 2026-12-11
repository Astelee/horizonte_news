// Arte das recompensas do Check-in — PORTE FIEL dos CustomPainters de
// lib/widgets/checkin_reward_painters.dart (os 8 emblemas).
//
// Tradução linha a linha do `paint()` do app: mesmas constantes, cores, ordem
// de desenho e fórmulas. O app usa um Ticker cru: `t` = segundos / 6 e NUNCA
// volta a zero (só a varredura da coroa usa `% 1.0`, de propósito).
// Cada emblema é desenhado num quadrado de `size` px lógicos (42, 64, 88, 120…),
// sem recorte e sem halo extra — exatamente como o app.
//
// Módulo ES puro: não toca o DOM na importação (testável em Node).
import { Fx, TAU, op } from './premium-avatars-art.js';

const PI = Math.PI;
const WHITE = '#FFFFFF';

/** Pseudo-aleatório determinístico 0..1 (igual ao `_rnd` do app). */
export const rnd = (seed) => {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return x - Math.floor(x);
};

/** Halo suave com blur de verdade (`_glow`): sigma = raio * 0.5. */
function glow(f, x, y, radius, color, a) {
  f.blurCircle(radius * 0.5, op(color, a), x, y, radius);
}

/** Brasas subindo (`_embers`). */
function embers(f, cx, cy, radius, t, count, color, maxSize) {
  for (let i = 0; i < count; i++) {
    const phase = (t + rnd(i * 3 + 1)) % 1;
    const ang = rnd(i * 7 + 2) * TAU;
    const dist = radius * (0.35 + 0.75 * rnd(i * 5 + 3));
    const x = cx + Math.cos(ang) * dist * (0.6 + 0.4 * phase);
    const y = cy + Math.sin(ang) * dist * 0.4 - phase * radius * 0.9;
    const fade = Math.sin(phase * PI);
    f.blurCircle(1.2, op(color, 0.85 * fade), x, y, maxSize * (0.4 + 0.6 * fade));
  }
}

/** Limites de uma lista de pontos (Path.getBounds do Skia inclui os pontos de controle). */
function bounds(pts) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) {
    if (x < x0) x0 = x; if (x > x1) x1 = x;
    if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return { x0, y0, x1, y1 };
}

/** LinearGradient bottomCenter → topCenter sobre os limites (`_flameFill`). */
const vUp = (f, b, colors) => f.linear((b.x0 + b.x1) / 2, b.y1, (b.x0 + b.x1) / 2, b.y0, colors);
/** LinearGradient topCenter → bottomCenter. */
const vDown = (f, b, colors) => f.linear((b.x0 + b.x1) / 2, b.y0, (b.x0 + b.x1) / 2, b.y1, colors);

/** Chama (gota com ponta) — `_flamePath` + `_flameFill`. */
function flame(f, cx, baseY, w, h, flick, colors) {
  const g = f.g;
  const tipX = cx + flick * w * 0.18;
  const c1 = [cx - w * 0.62, baseY - h * 0.10], c2 = [cx - w * 0.52, baseY - h * 0.62], tip = [tipX, baseY - h];
  const c3 = [cx + w * 0.52, baseY - h * 0.62], c4 = [cx + w * 0.62, baseY - h * 0.10];
  const b = bounds([[cx, baseY], c1, c2, tip, c3, c4]);
  g.beginPath();
  g.moveTo(cx, baseY);
  g.bezierCurveTo(c1[0], c1[1], c2[0], c2[1], tip[0], tip[1]);
  g.bezierCurveTo(c3[0], c3[1], c4[0], c4[1], cx, baseY);
  g.closePath();
  f.fill(vUp(f, b, colors));
}

const dir = (a) => [Math.cos(a), Math.sin(a)];

// ═══════════════════════════════════════════════════════════════════════════
// 1) FAÍSCA
function faisca(f, t, accent) {
  const { cx, cy, S: u } = f;
  const flick = Math.sin(t * PI * 6);
  glow(f, cx, cy, u * 0.34, accent, 0.30 + 0.10 * Math.abs(flick));
  flame(f, cx, cy + u * 0.26, u * 0.46, u * 0.62, flick, ['#CC2200', accent, '#FFD54F']);
  flame(f, cx, cy + u * 0.26, u * 0.24, u * 0.34, -flick * 0.8, ['#FFB300', WHITE]);
  embers(f, cx, cy, u * 0.5, t, 8, '#FFCC80', u * 0.03);
}

// 2) BRASA VIVA
function brasaViva(f, t, accent) {
  const { cx, cy, S: u } = f;
  const beat = Math.pow(Math.abs(Math.sin(t * PI * 4)), 3);
  const r = u * (0.20 + 0.05 * beat);
  glow(f, cx, cy, u * 0.42, accent, 0.28 + 0.22 * beat);
  for (let i = 0; i < 3; i++) {
    const p = (t * 2 + i / 3) % 1;
    f.circleStroke(cx, cy, u * (0.22 + 0.26 * p), op(accent, 0.45 * (1 - p)), u * 0.018);
  }
  f.circle(cx, cy, r * 1.4, f.radial(cx, cy, r * 1.6,
    ['#FFFFFF', '#FFB300', '#FF6B00', '#8A1500'], [0, 0.3, 0.65, 1]));
  for (let i = 0; i < 5; i++) {
    const a = rnd(i * 11 + 4) * TAU;
    const [c0, s0] = dir(a), [c1, s1] = dir(a + 0.25);
    f.line(cx + c0 * r * 0.3, cy + s0 * r * 0.3, cx + c1 * r * 1.2, cy + s1 * r * 1.2,
      op('#FFE0B2', 0.55 + 0.3 * beat), u * 0.012, 'round');
  }
  embers(f, cx, cy, u * 0.5, t, 10, '#FFAB40', u * 0.028);
}

// 3) ANEL DE FOGO
function anelDeFogo(f, t, accent) {
  const { g, cx, cy, S: u } = f;
  const R = u * 0.38;
  glow(f, cx, cy, R * 1.15, accent, 0.24);
  f.circleStroke(cx, cy, R, '#1A0A00', u * 0.07);

  g.save();
  g.translate(cx, cy); g.rotate(t * TAU); g.translate(-cx, -cy);
  g.beginPath(); g.arc(cx, cy, R, 0, PI * 1.55);
  f.stroke(f.sweep(cx, cy, 0, [op(accent, 0), accent, '#FFF3E0'], [0, 0.8, 1]), u * 0.06, 'round');
  g.restore();

  g.save();
  g.translate(cx, cy); g.rotate(-t * TAU * 0.7); g.translate(-cx, -cy);
  g.beginPath(); g.arc(cx, cy, R * 0.86, 0, PI * 0.9);
  f.stroke(op('#FFB74D', 0.85), u * 0.025, 'round');
  g.restore();

  for (let i = 0; i < 14; i++) {
    const a = t * TAU + rnd(i * 5 + 1) * TAU;
    const rr = R + (rnd(i * 9 + 2) - 0.5) * u * 0.14;
    f.blurCircle(1.2, op('#FFCC80', 0.8), cx + Math.cos(a) * rr, cy + Math.sin(a) * rr,
      u * (0.008 + 0.014 * rnd(i * 3 + 7)));
  }
}

// 4) CHAMA DUPLA
function chamaDupla(f, t, accent) {
  const { cx, cy, S: u } = f;
  const orbit = u * 0.20;
  const a = t * TAU;
  glow(f, cx, cy, u * 0.36, accent, 0.22);
  f.circleStroke(cx, cy, orbit, op(WHITE, 0.10), u * 0.008);
  const p1 = [cx + Math.cos(a) * orbit, cy + Math.sin(a) * orbit];
  const p2 = [cx + Math.cos(a + PI) * orbit, cy + Math.sin(a + PI) * orbit];
  const one = (at, flick, colors, scale) =>
    flame(f, at[0], at[1] + u * 0.10 * scale, u * 0.26 * scale, u * 0.40 * scale, flick, colors);
  const drawDark = () => one(p2, Math.sin(t * 20), ['#3A0A00', '#CC2200', '#FF3D00'], 0.95);
  const drawLight = () => one(p1, Math.cos(t * 20), ['#FF6B00', '#FFD54F', WHITE], 1.0);
  if (Math.sin(a) > 0) { drawLight(); drawDark(); } else { drawDark(); drawLight(); }
  embers(f, cx, cy, u * 0.5, t, 9, WHITE, u * 0.02);
}

// 5) COROA ÍGNEA
function coroaIgnea(f, t, accent) {
  const { g, cx, cy, S: u } = f;
  const pulse = 0.5 + 0.5 * Math.sin(t * TAU);
  glow(f, cx, cy, u * 0.40, accent, 0.26 + 0.14 * pulse);
  const left = cx - u * 0.30, right = cx + u * 0.30;
  const baseY = cy + u * 0.20, topY = cy - u * 0.20, midDip = cy + u * 0.02;
  const body = [
    [left, baseY], [left - u * 0.02, topY], [cx - u * 0.15, midDip], [cx - u * 0.07, topY - u * 0.05],
    [cx, midDip - u * 0.02], [cx + u * 0.07, topY - u * 0.05], [cx + u * 0.15, midDip],
    [right + u * 0.02, topY], [right, baseY],
  ];
  const bb = bounds(body);
  f.poly(body);
  f.fill(vDown(f, bb, ['#FFF3B0', '#FFC107', '#FF6B00']));
  f.poly(body);
  f.stroke('#FFE082', u * 0.014, 'butt', 'round');

  f.rrect(left, baseY - u * 0.05, right - left, u * 0.09, u * 0.02, '#8A2A00');
  for (let i = 0; i < 5; i++) {
    f.circle(left + (right - left) * (0.12 + 0.19 * i), baseY - u * 0.005, u * 0.017, op(WHITE, 0.7 + 0.3 * pulse));
  }

  const tips = [[left - u * 0.02, topY], [cx - u * 0.07, topY - u * 0.05], [cx + u * 0.07, topY - u * 0.05], [right + u * 0.02, topY]];
  tips.forEach((tp, i) => {
    flame(f, tp[0], tp[1] + u * 0.01, u * 0.07, u * (0.12 + 0.03 * pulse),
      Math.sin(t * PI * 8 + i), ['#FF6B00', '#FFF3E0']);
  });

  const span = (right - left) + u * 0.30;
  const sweepX = left - u * 0.15 + span * ((t * 1.5) % 1);
  g.save();
  f.poly(body); g.clip();
  f.blur(u * 0.03, op(WHITE, 0.35), (c) => {
    c.beginPath(); c.rect(sweepX - u * 0.05, topY - u * 0.1, u * 0.10, u * 0.5); c.fill();
  });
  g.restore();

  embers(f, cx, cy, u * 0.5, t, 10, '#FFE082', u * 0.026);
}

// 6) ECLIPSE
function eclipse(f, t, accent) {
  const { g, cx, cy, S: u } = f;
  const r = u * 0.24;
  const pulse = 0.5 + 0.5 * Math.sin(t * TAU);
  glow(f, cx, cy, u * 0.42, accent, 0.30 + 0.12 * pulse);

  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * TAU + t * PI * 0.4;
    const len = u * (0.10 + 0.07 * rnd(i * 4 + 1)) * (0.85 + 0.25 * Math.sin(t * PI * 6 + i));
    const [c, s] = dir(a);
    f.blur(1.0, op('#FFB74D', 0.55), (k) => {
      k.beginPath(); k.moveTo(cx + c * r * 1.02, cy + s * r * 1.02); k.lineTo(cx + c * (r + len), cy + s * (r + len));
      k.lineWidth = u * 0.012; k.lineCap = 'round'; k.stroke();
    });
  }
  f.blur(u * 0.008, '#FFE0B2', (k) => {
    k.beginPath(); k.arc(cx, cy, r * 1.06, 0, TAU); k.lineWidth = u * 0.02; k.stroke();
  });
  const gx = cx - 0.3 * r, gy = cy - 0.3 * r;
  f.circle(cx, cy, r, f.addStops(g.createRadialGradient(gx, gy, 0, gx, gy, r), ['#1C1208', '#000000']));
  const da = t * TAU;
  const dx = cx + Math.cos(da) * r * 1.06, dy = cy + Math.sin(da) * r * 1.06;
  glow(f, dx, dy, u * 0.05, WHITE, 0.9);
  f.circle(dx, dy, u * 0.014, WHITE);
  embers(f, cx, cy, u * 0.5, t, 8, '#FF9800', u * 0.022);
}

// 7) FÊNIX DE CINZAS
function fenix(f, t, accent) {
  const { g, cx, cy, S: u } = f;
  const flap = Math.sin(t * TAU);
  const rebirth = Math.pow(Math.max(0, Math.sin(t * TAU - 1.2)), 2);
  glow(f, cx, cy, u * 0.42, accent, 0.26 + 0.20 * rebirth);
  const root = [cx, cy + u * 0.02];
  const colors = ['#3A0A00', '#CC2200', '#FF6B00', '#FFC400'];

  for (const right of [false, true]) {
    const d = right ? 1 : -1;
    const pts = [root];
    g.beginPath();
    g.moveTo(root[0], root[1]);
    for (let i = 0; i < 5; i++) {
      const k = i / 4;
      const ang = (-0.55 + k * 1.05) + flap * 0.25;
      const len = u * (0.30 + 0.16 * (1 - Math.abs(k - 0.35)));
      const tip = [root[0] + d * Math.cos(ang) * len, root[1] - Math.sin(ang) * len * 0.9 + k * u * 0.10];
      const ctrl = [root[0] + d * len * 0.45, root[1] - u * 0.22 * (1 - k) - flap * u * 0.05];
      g.quadraticCurveTo(ctrl[0], ctrl[1], tip[0], tip[1]);
      const back = [root[0], root[1] + u * 0.02 * i];
      g.lineTo(back[0], back[1]);
      pts.push(ctrl, tip, back);
    }
    g.closePath();
    f.fill(vUp(f, bounds(pts), colors));
    // o contorno reusa o mesmo caminho
    f.stroke(op('#FFCC80', 0.7), u * 0.008);
  }

  flame(f, cx, cy + u * 0.20, u * 0.15, u * 0.34, flap * 0.4, ['#FF6B00', '#FFE082', WHITE]);
  f.circle(cx, cy - u * 0.10, u * 0.022, WHITE);

  for (let i = 0; i < 10; i++) {
    const p = (t + rnd(i * 6 + 1)) % 1;
    f.circle(cx + (rnd(i * 4 + 2) - 0.5) * u * 0.7, cy + u * 0.05 + p * u * 0.35, u * 0.012, op(WHITE, 0.35 * (1 - p)));
  }
  embers(f, cx, cy, u * 0.5, t, 12, '#FFAB40', u * 0.026);
}

// 8) SOL DO HORIZONTE
function sol(f, t) {
  const { cx, cy, S: u } = f;
  const pulse = 0.5 + 0.5 * Math.sin(t * TAU);
  const r = u * 0.19;
  glow(f, cx, cy, u * 0.50, '#FF6B00', 0.22 + 0.10 * pulse);
  glow(f, cx, cy, u * 0.34, '#FFB300', 0.30 + 0.12 * pulse);

  const rays = (n, inner, outer, rot, w, col) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rot;
      const wob = 0.85 + 0.25 * Math.sin(t * PI * 4 + i * 1.7);
      const [c, s] = dir(a);
      f.line(cx + c * inner, cy + s * inner, cx + c * (inner + (outer - inner) * wob), cy + s * (inner + (outer - inner) * wob), col, w, 'round');
    }
  };
  rays(16, r * 1.25, u * 0.47, t * PI * 0.5, u * 0.018, op('#FFD54F', 0.9));
  rays(16, r * 1.20, u * 0.36, -t * PI * 0.7 + 0.2, u * 0.012, op(WHITE, 0.75));

  f.circleStroke(cx, cy, r * 1.18, '#FFE082', u * 0.016);
  f.circle(cx, cy, r, f.radial(cx, cy, r, [WHITE, '#FFE082', '#FFB300', '#FF6B00'], [0, 0.35, 0.7, 1]));

  const y = cy - r * 1.55;
  const crown = [
    [cx - u * 0.10, y + u * 0.05], [cx - u * 0.11, y - u * 0.01], [cx - u * 0.05, y + u * 0.02], [cx, y - u * 0.05],
    [cx + u * 0.05, y + u * 0.02], [cx + u * 0.11, y - u * 0.01], [cx + u * 0.10, y + u * 0.05],
  ];
  f.poly(crown);
  f.fill(vDown(f, bounds(crown), [WHITE, '#FFC107']));
  embers(f, cx, cy, u * 0.5, t, 16, WHITE, u * 0.024);
}

/** Um desenhista por emblema, na ordem do catálogo (chave = id do enum). */
export const CHECKIN_PAINTERS = {
  faisca, brasaViva, anelDeFogo, chamaDupla, coroaIgnea, eclipse, fenixDeCinzas: fenix, solDoHorizonte: sol,
};

/** Pinta o emblema `id` num quadrado de `size` px lógicos.
 *  `t` = segundos / 6 (sem wrap). `accent` = accentColor do catálogo. */
export function paintCheckinReward(g, id, size, t = 0, accent = '#FF8C3A') {
  const paint = CHECKIN_PAINTERS[id] || CHECKIN_PAINTERS.faisca;
  g.save();
  try { paint(new Fx(g, size), t, accent); } finally { g.restore(); }
}

// ── Catálogo mínimo (chave de gravação → id do painter + cor de destaque) ──
// Espelha CheckinRewardsConfig (accentColor) sem importar checkin.js (que é
// pesado): o selo ao lado do avatar é usado em todas as telas.
export const CHECKIN_EMBLEMS = {
  checkin_faisca: { id: 'faisca', accent: '#FF8C3A' },
  checkin_brasa_viva: { id: 'brasaViva', accent: '#FF6B00' },
  checkin_anel_de_fogo: { id: 'anelDeFogo', accent: '#FF9100' },
  checkin_chama_dupla: { id: 'chamaDupla', accent: '#FF5722' },
  checkin_coroa_ignea: { id: 'coroaIgnea', accent: '#FFC107' },
  checkin_eclipse: { id: 'eclipse', accent: '#FF7A1A' },
  checkin_fenix_de_cinzas: { id: 'fenixDeCinzas', accent: '#FF5722' },
  checkin_sol_do_horizonte: { id: 'solDoHorizonte', accent: '#FFD54F' },
};

/** Desenha o emblema num <canvas>, nítido em telas retina (dpr ≤ 2).
 *  `locked`: quadro congelado e escurecido (ColorFilter do app). */
export function paintCheckinCanvas(canvas, id, accent, t = 0, locked = false) {
  if (!canvas || typeof canvas.getContext !== 'function') return false;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;
  const size = canvas.__chkSize || (canvas.__chkSize = canvas.width || 96);
  // O app desenha sem recorte: o glow (blur) vaza para fora do quadrado de
  // `size`. No portal o canvas é maior (margem de 75 % do size em cada lado) e
  // volta ao tamanho de layout com margem negativa — assim o brilho não é
  // cortado em quadrado e nada se desloca.
  const pad = Math.round(size * 0.75);
  const total = size + 2 * pad;
  const dpr = Math.min((typeof devicePixelRatio === 'number' && devicePixelRatio) || 1, 2);
  const px = Math.round(total * dpr);
  if (canvas.width !== px) {
    canvas.width = px; canvas.height = px;
    if (canvas.style) {
      canvas.style.width = `${total}px`; canvas.style.height = `${total}px`;
      canvas.style.margin = `${-pad}px`; canvas.style.display = 'block';
      canvas.style.maxWidth = 'none'; canvas.style.pointerEvents = 'none';
    }
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, px, px);
  ctx.setTransform(px / total, 0, 0, px / total, pad * (px / total), pad * (px / total));
  ctx.save();
  if (locked) {
    ctx.globalAlpha = 0.55;
    if ('filter' in ctx) ctx.filter = 'grayscale(1) brightness(0.36)';
  }
  paintCheckinReward(ctx, id, size, locked ? 0 : t, accent);
  ctx.restore();
  return true;
}

// ── Selo flutuante ao lado do avatar (app_avatar.dart) ─────────────────────
/** Tamanho do emblema: (size · 0.42) limitado a 14–28 px. */
export const checkinBadgeSize = (avatarSize) => Math.min(28, Math.max(14, avatarSize * 0.42));

/** HTML do selo (canto inferior direito do avatar, sobre um disco #0A0A0A com
 *  1,5 px de folga). `total` = lado da caixa do avatar com a aura.
 *  Chave desconhecida/vazia → '' (o app também não desenha nada). */
export function checkinAvatarBadgeHtml(key, avatarSize, total) {
  const e = CHECKIN_EMBLEMS[key];
  if (!e) return '';
  const bs = checkinBadgeSize(avatarSize);
  const off = (total - avatarSize) / 2 - bs * 0.12;
  ensureCheckinBadgeLoop();
  return `<span class="av__checkin" style="right:${off.toFixed(2)}px;bottom:${off.toFixed(2)}px" aria-hidden="true"><canvas data-av-checkin="${key}" width="${bs.toFixed(2)}" height="${bs.toFixed(2)}"></canvas></span>`;
}

// Um único rAF para todos os selos da página (o app anima cada um com seu
// Ticker de 6 s). Pausa com a aba oculta, desenha 1 quadro com movimento
// reduzido e se desliga sozinho quando não há mais selos na tela.
let badgeRaf = 0;
let badgeIdle = 0;
let badgeLast = 0;
const BADGE_FRAME_MS = 33;

function reducedMotion() {
  try { return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
}

function onScreen(cv) {
  try {
    const r = cv.getBoundingClientRect();
    return r.bottom > 0 && r.top < (innerHeight || 0) + 40 && r.right > 0;
  } catch { return true; }
}

export function ensureCheckinBadgeLoop() {
  if (badgeRaf || typeof requestAnimationFrame !== 'function' || typeof document === 'undefined') return;
  badgeIdle = 0;
  const tick = (now) => {
    badgeRaf = 0;
    const list = document.querySelectorAll('canvas[data-av-checkin]');
    if (!list.length) { if (++badgeIdle > 90) return; } else badgeIdle = 0;
    if (!document.hidden && now - badgeLast >= BADGE_FRAME_MS) {
      badgeLast = now;
      const still = reducedMotion();
      for (const cv of list) {
        if (still && cv.__chkDrawn) continue;
        if (!onScreen(cv)) continue;
        const e = CHECKIN_EMBLEMS[cv.getAttribute('data-av-checkin')];
        if (!e) continue;
        try { paintCheckinCanvas(cv, e.id, e.accent, still ? 0.12 : now / 6000); cv.__chkDrawn = true; } catch { /* mantém o quadro */ }
      }
    }
    badgeRaf = requestAnimationFrame(tick);
  };
  badgeRaf = requestAnimationFrame(tick);
}