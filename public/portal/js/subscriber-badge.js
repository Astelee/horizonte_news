// Selo de assinante (VIP) — PORTE FIEL de lib/widgets/subscriber_badge.dart.
// Losango facetado dourado (#FFD54F → #FF6B00) com aura pulsante (controller
// de 2 s com reverse), varredura de brilho (Ticker de 3 s, sem wrap) e estrela
// de 4 pontas no centro. O app desenha numa área de size·1.8; como a aura vai
// até 2,1·half (= 1,05·size) e o canvas não pode vazar, o portal usa um canvas
// de 2,2·size centrado na mesma caixa de layout (compact = só size × size).
import { Fx, TAU, rev, op } from './premium-avatars-art.js';

const PI = Math.PI;
const GOLD = '#FFD54F';
const ORANGE = '#FF6B00';
const TRANSPARENT = 'rgba(0,0,0,0)';

/** Desenha o selo. `side` = lado do canvas; `core` = size do app; `aura` 0..1;
 *  `sweep` = segundos / 3 (cresce sem limite; o % 1 é feito aqui, como no app). */
export function paintSubscriberBadge(g, side, core, aura, sweep) {
  const f = new Fx(g, side);
  const cx = side / 2, cy = side / 2, half = core / 2;

  // Aura pulsante.
  f.circle(cx, cy, half * 2.1, f.radial(cx, cy, half * 2.1, [op(GOLD, 0.32 * aura), TRANSPARENT]));

  // Corpo: losango facetado.
  const d = [[cx, cy - half], [cx + half * 0.78, cy], [cx, cy + half], [cx - half * 0.78, cy]];
  f.poly(d);
  f.fill(f.linear(cx, cy - half, cx, cy + half, [GOLD, ORANGE]));

  // Facetas internas.
  for (const [x, y] of d) f.line(x, y, cx, cy, 'rgba(255,255,255,0.5)', 0.8);

  // Contorno.
  f.poly(d);
  f.stroke('rgba(255,255,255,0.7)', 1.0);

  // Varredura de brilho (clip no losango).
  g.save();
  f.poly(d); g.clip();
  const margin = half * 0.6;
  const span = 2 * half + margin * 2;
  const phase = ((sweep % 1) + 1) % 1;
  const sx = cx - half - margin + span * phase;
  const rx = sx - half * 0.3, rw = half * 0.6;
  g.beginPath(); g.rect(rx, cy - half, rw, core);
  f.fill(f.linear(rx, 0, rx + rw, 0, [TRANSPARENT, 'rgba(255,255,255,0.75)', TRANSPARENT]));
  g.restore();

  // Estrela central.
  const r = half * 0.22;
  g.beginPath();
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU;
    const ox = cx + Math.cos(a) * r, oy = cy + Math.sin(a) * r;
    if (i === 0) g.moveTo(ox, oy); else g.lineTo(ox, oy);
    const ia = a + PI / 4;
    g.lineTo(cx + Math.cos(ia) * r * 0.35, cy + Math.sin(ia) * r * 0.35);
  }
  g.closePath();
  f.fill('rgba(255,255,255,0.95)');
}

/** Desenha o selo num <canvas> (nítido em retina). `ms` = relógio em ms. */
export function paintSubscriberCanvas(cv, ms = 0) {
  if (!cv || typeof cv.getContext !== 'function') return false;
  const ctx = cv.getContext('2d');
  if (!ctx) return false;
  const side = cv.__subSide || (cv.__subSide = cv.width || 28);
  const core = Number(cv.getAttribute ? cv.getAttribute('data-size') : cv.dataset?.size) || side / 2.2;
  const dpr = Math.min((typeof devicePixelRatio === 'number' && devicePixelRatio) || 1, 2);
  const px = Math.round(side * dpr);
  if (cv.width !== px) {
    cv.width = px; cv.height = px;
    if (cv.style) { cv.style.width = `${side}px`; cv.style.height = `${side}px`; }
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, px, px);
  ctx.setTransform(px / side, 0, 0, px / side, 0, 0);
  paintSubscriberBadge(ctx, side, core, rev(ms, 2000), ms / 3000);
  return true;
}

/** HTML do selo. `compact` (padrão do perfil/comentários/pódio) ocupa só
 *  size × size no layout; sem compact ocupa 1,8·size, como no app. */
export function subscriberBadgeHtml(size = 13, { compact = true } = {}) {
  const side = Math.ceil(size * 2.2);
  const box = compact ? size : Math.round(size * 1.8);
  ensureSubscriberLoop();
  return `<span class="sub-badge" style="width:${box}px;height:${box}px" role="img" aria-label="Assinante Premium"><canvas data-sub-badge data-size="${size}" width="${side}" height="${side}" aria-hidden="true"></canvas></span>`;
}

// Um único rAF para todos os selos; pausa com a aba oculta, 1 quadro com
// movimento reduzido, e se desliga quando não há selos na tela.
let raf = 0, idle = 0, last = 0;
const reduced = () => { try { return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
const visible = (cv) => { try { const r = cv.getBoundingClientRect(); return r.bottom > 0 && r.top < (innerHeight || 0) + 40; } catch { return true; } };

export function ensureSubscriberLoop() {
  if (raf || typeof requestAnimationFrame !== 'function' || typeof document === 'undefined') return;
  idle = 0;
  const tick = (now) => {
    raf = 0;
    const list = document.querySelectorAll('canvas[data-sub-badge]');
    if (!list.length) { if (++idle > 90) return; } else idle = 0;
    if (!document.hidden && now - last >= 33) {
      last = now;
      const still = reduced();
      for (const cv of list) {
        if (still && cv.__subDrawn) continue;
        if (!visible(cv)) continue;
        try { paintSubscriberCanvas(cv, still ? 0 : now); cv.__subDrawn = true; } catch { /* mantém o quadro */ }
      }
    }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
}