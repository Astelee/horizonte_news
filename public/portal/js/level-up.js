// Animação de level-up do portal — espelha lib/widgets/level_up_overlay.dart
// + o gatilho de lib/screens/profile_screen.dart (UserXpProvider.onLevelUp).
//
// Regras do app, replicadas aqui (e documentadas no perfil):
//  - O callback só existe no perfil e é anulado ao sair dele: uma subida
//    de nível fora do perfil é PERDIDA — não há fila nem "level-up
//    pendente" para mostrar depois.
//  - O PRIMEIRO evento do listener é ignorado (é o estado atual, não uma
//    subida): só dispara quando o nível novo é maior que o anterior.
//  - Sequência: t=0 explosão de 100 partículas (1200 ms) + confete de 110
//    peças (3000 ms); t=200 ms o painel entra (700 ms, elástico + fade) e
//    o número conta de newLevel-1 até newLevel; aura radial pulsante
//    (1500 ms); fundo preto 75%; saída automática ~3,7 s (fade 500 ms);
//    toque fecha antes. Painel: 82% de largura, fundo #080808, borda
//    1,5 px na cor do nível, "LEVEL UP!" 13 px/900 com tracking 5 em
//    gradiente, número 80 px/900 em gradiente, título em pílula,
//    "Desbloqueado: {nextLevelUnlock(newLevel-1)}", chip "Moldura
//    {raridade}". Dados de levels.js (espelho de badge_config.dart).
// ES module: as funções puras são testáveis em Node; só showLevelUpOverlay
// toca o DOM (canvas + timers injetáveis para teste).
import { levelColor, levelGradient, levelTitle, rarityLabel, nextLevelUnlock, clampLevel } from './levels.js';
import { esc } from './render.js';

export const LEVEL_UP_TIMES = {
  panelDelayMs: 200,
  entryMs: 700,
  particleMs: 1200,
  confettiMs: 3000,
  auraMs: 1500,
  autoCloseMs: 3700, // 200 ms de espera + 3500 ms visível, como no app
  exitMs: 500,
};
export const LEVEL_UP_PARTICLE_COUNT = 100;
export const LEVEL_UP_CONFETTI_COUNT = 110;

/** Rastreador do gatilho: devolve true só quando o nível SUBIU em relação
 *  ao snapshot anterior; o primeiro snapshot só calibra. Sem fila: se a
 *  subida acontece fora do perfil, ninguém chama check() e ela se perde
 *  — igual ao app. */
export function createLevelUpTracker() {
  let prev = null;
  return {
    check(level) {
      const lv = clampLevel(level);
      const up = prev !== null && lv > prev;
      prev = lv;
      return up;
    },
  };
}

// RNG com semente fixa (mesmo mulberry32 de ranking.js): o quadro é
// determinístico e testável.
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hexToRgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mixHex = (a, b, t) => {
  const x = hexToRgb(a), y = hexToRgb(b);
  return `rgb(${Math.round(x[0] + (y[0] - x[0]) * t)},${Math.round(x[1] + (y[1] - x[1]) * t)},${Math.round(x[2] + (y[2] - x[2]) * t)})`;
};

/** 100 partículas da explosão — paleta do nível (branco + cor + gradiente
 *  + meio-termo), como no app. Pura e determinística (seed = nível). */
export function makeLevelUpParticles(level, seed = level) {
  const rng = mulberry32(seed);
  const color = levelColor(level);
  const grad = levelGradient(level);
  const mid = mixHex(grad[0], grad[1], 0.5);
  const palette = ['#FFFFFF', color, grad[0], grad[1], mid];
  const out = [];
  for (let i = 0; i < LEVEL_UP_PARTICLE_COUNT; i++) {
    out.push({
      angle: rng() * 2 * Math.PI,
      speed: 70 + rng() * 260,
      size: 2 + rng() * 5.5,
      color: palette[i % palette.length],
      fadeStart: 0.3 + rng() * 0.3,
    });
  }
  return out;
}

/** 110 peças de confete — mesmas cores do app (gradiente do nível +
 *  dourado, roxo, verde, vermelho, branco, rosa, ciano). */
export function makeLevelUpConfetti(level, seed = level * 7 + 1) {
  const rng = mulberry32(seed);
  const grad = levelGradient(level);
  const mid = mixHex(grad[0], grad[1], 0.5);
  const colors = [grad[0], grad[1], mid, '#FFD700', '#7289DA', '#43B581', '#ED4245', '#FFFFFF', '#FF78C4', '#00D4FF'];
  const out = [];
  for (let i = 0; i < LEVEL_UP_CONFETTI_COUNT; i++) {
    out.push({
      x: rng(),
      delay: rng() * 0.5,
      speed: 0.3 + rng() * 0.7,
      size: 4 + rng() * 8,
      color: colors[Math.floor(rng() * colors.length)],
      rotationSpeed: (rng() - 0.5) * 6,
      isRect: rng() < 0.5,
      swayAmplitude: 30 + rng() * 60,
      swayFreq: 1 + rng() * 3,
    });
  }
  return out;
}

/** Painel central — mesma marcação do _buildPanel do app. O número começa
 *  em newLevel-1 (data-from) e a animação conta até newLevel. */
export function levelUpPanelHtml(newLevel) {
  const lv = clampLevel(newLevel);
  const color = levelColor(lv);
  const grad = levelGradient(lv);
  const gradCss = `linear-gradient(135deg, ${grad[0]}, ${grad[1]})`;
  const unlock = nextLevelUnlock(lv - 1);
  return `<div class="lvlup__panel" style="--lvl-c:${color};--lvl-grad:${gradCss}">
    <span class="lvlup__kicker">LEVEL UP!</span>
    <span class="lvlup__num" data-from="${lv - 1}" data-to="${lv}">${lv - 1}</span>
    <span class="lvlup__title">${esc(levelTitle(lv).toUpperCase())}</span>
    <span class="lvlup__div" aria-hidden="true"></span>
    ${unlock ? `<span class="lvlup__unlock">🔓 Desbloqueado: ${esc(unlock)}</span>` : ''}
    <span class="lvlup__chip">🛡 Moldura ${esc(rarityLabel(lv))}</span>
  </div>`;
}

export const LEVEL_UP_CSS = `
.lvlup{position:fixed;inset:0;z-index:120;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.75);cursor:pointer;opacity:1;transition:opacity .5s ease-in}
.lvlup--exit{opacity:0}
.lvlup canvas{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.lvlup__aura{position:absolute;left:50%;top:50%;width:min(82vw,420px);aspect-ratio:1;border-radius:50%;transform:translate(-50%,-50%);pointer-events:none;animation:lvlup-aura 1.5s ease-in-out infinite alternate}
@keyframes lvlup-aura{from{opacity:.6;transform:translate(-50%,-50%) scale(.85)}to{opacity:1;transform:translate(-50%,-50%) scale(1)}}
.lvlup__panel{position:relative;width:82%;max-width:420px;padding:36px 28px;border-radius:28px;background:#080808;border:1.5px solid var(--lvl-c);box-shadow:0 0 40px 4px color-mix(in srgb,var(--lvl-c) 35%,transparent);display:flex;flex-direction:column;align-items:center;text-align:center;animation:lvlup-in .7s cubic-bezier(.34,1.56,.64,1) .2s backwards}
@keyframes lvlup-in{from{opacity:0;transform:scale(0)}to{opacity:1;transform:scale(1)}}
.lvlup__kicker{font-size:13px;font-weight:900;letter-spacing:5px;background:var(--lvl-grad);-webkit-background-clip:text;background-clip:text;color:transparent;-webkit-text-fill-color:transparent}
.lvlup__num{margin-top:20px;font-size:80px;font-weight:900;line-height:1;background:var(--lvl-grad);-webkit-background-clip:text;background-clip:text;color:transparent;-webkit-text-fill-color:transparent}
.lvlup__title{margin-top:8px;padding:6px 16px;border-radius:20px;background:var(--lvl-grad);color:#fff;font-size:13px;font-weight:800;letter-spacing:2px;box-shadow:0 0 14px color-mix(in srgb,var(--lvl-c) 50%,transparent)}
.lvlup__div{width:100%;height:1px;margin:24px 0 20px;background:linear-gradient(90deg,transparent,var(--lvl-c),transparent)}
.lvlup__unlock{color:var(--lvl-c);font-size:12px;font-weight:700}
.lvlup__chip{margin-top:16px;padding:6px 14px;border-radius:20px;background:color-mix(in srgb,var(--lvl-c) 12%,transparent);border:1px solid color-mix(in srgb,var(--lvl-c) 40%,transparent);color:var(--lvl-c);font-size:11px;font-weight:700;letter-spacing:.5px}
.lvlup__hint{position:absolute;left:0;right:0;bottom:60px;text-align:center;color:rgba(255,255,255,.5);font-size:13px;letter-spacing:.5px;pointer-events:none}
@media (prefers-reduced-motion:reduce){.lvlup__panel,.lvlup__aura{animation:none}}
`;

let cssInjected = false;
function ensureCss(doc) {
  if (cssInjected || !doc || typeof doc.createElement !== 'function') return;
  if (doc.getElementById && doc.getElementById('level-up-css')) { cssInjected = true; return; }
  const style = doc.createElement('style');
  style.id = 'level-up-css';
  style.textContent = LEVEL_UP_CSS;
  doc.head.appendChild(style);
  cssInjected = true;
}

/** Mostra o overlay de level-up. Devolve a função de fechamento.
 *  `env` injeta document/requestAnimationFrame/setTimeout (testes).
 *  Sem canvas ou sem rAF (movimento reduzido), mostra só o painel. */
export function showLevelUpOverlay(newLevel, env = {}) {
  const doc = env.document || (typeof document !== 'undefined' ? document : null);
  if (!doc || typeof doc.createElement !== 'function' || !doc.body) return () => {};
  const raf = env.requestAnimationFrame || (typeof requestAnimationFrame !== 'undefined' ? requestAnimationFrame : null);
  const setT = env.setTimeout || setTimeout;
  const clearT = env.clearTimeout || clearTimeout;
  const lv = clampLevel(newLevel);
  const color = levelColor(lv);
  const grad = levelGradient(lv);
  ensureCss(doc);

  const overlay = doc.createElement('div');
  overlay.className = 'lvlup';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-label', `Você subiu para o nível ${lv}!`);
  overlay.innerHTML = `<div class="lvlup__aura" style="background:radial-gradient(circle, ${color}40 0%, transparent 70%)"></div>`
    + levelUpPanelHtml(lv)
    + `<span class="lvlup__hint">Toque para continuar</span>`;
  const canvas = doc.createElement('canvas');
  overlay.appendChild(canvas);
  doc.body.appendChild(overlay);

  const numEl = overlay.querySelector ? overlay.querySelector('.lvlup__num') : null;
  const reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let done = false;
  let rafId = 0;
  const timers = [];
  const later = (fn, ms) => { const t = setT(fn, ms); timers.push(t); return t; };

  const close = () => {
    if (done) return;
    done = true;
    timers.forEach((t) => clearT(t));
    if (raf) cancelAnimationFrame(rafId);
    overlay.classList.add('lvlup--exit');
    later(() => { if (overlay.remove) overlay.remove(); else if (overlay.parentNode) overlay.parentNode.removeChild(overlay); }, LEVEL_UP_TIMES.exitMs);
  };
  overlay.addEventListener('click', close);

  if (!reduced && raf && typeof canvas.getContext === 'function') {
    const g = canvas.getContext('2d');
    const particles = makeLevelUpParticles(lv);
    const confetti = makeLevelUpConfetti(lv);
    const resize = () => {
      const w = overlay.clientWidth || (typeof innerWidth !== 'undefined' ? innerWidth : 360);
      const h = overlay.clientHeight || (typeof innerHeight !== 'undefined' ? innerHeight : 640);
      canvas.width = w; canvas.height = h;
    };
    resize();
    const start = Date.now();
    const cx = () => canvas.width / 2, cy = () => canvas.height / 2;
    const frame = () => {
      if (done) return;
      const elapsed = Date.now() - start;
      const w = canvas.width, h = canvas.height;
      if (g) {
        g.clearRect(0, 0, w, h);
        // Explosão de partículas (1200 ms, easeOutCubic)
        const pp = Math.min(1, elapsed / LEVEL_UP_TIMES.particleMs);
        const eased = 1 - Math.pow(1 - pp, 3);
        for (const p of particles) {
          const dist = p.speed * eased;
          const x = cx() + Math.cos(p.angle) * dist;
          const y = cy() + Math.sin(p.angle) * dist;
          const op = pp < p.fadeStart ? 1 : Math.max(0, 1 - (pp - p.fadeStart) / (1 - p.fadeStart));
          if (op <= 0) continue;
          g.globalAlpha = op;
          g.fillStyle = p.color;
          g.beginPath(); g.arc(x, y, p.size * (1 - pp * 0.3), 0, Math.PI * 2); g.fill();
          if (op > 0.3) {
            g.globalAlpha = op * 0.3;
            g.strokeStyle = p.color; g.lineWidth = p.size * 0.5; g.lineCap = 'round';
            g.beginPath();
            g.moveTo(cx() + Math.cos(p.angle) * dist * 0.7, cy() + Math.sin(p.angle) * dist * 0.7);
            g.lineTo(x, y); g.stroke();
          }
        }
        // Confete (3000 ms, com atraso por peça, balanço e rotação)
        const cp = Math.min(1, elapsed / LEVEL_UP_TIMES.confettiMs);
        for (const c of confetti) {
          const eff = Math.min(1, Math.max(0, (cp - c.delay) / (1 - c.delay)));
          if (eff <= 0) continue;
          const y = eff * c.speed * h * 1.2;
          const x = c.x * w + Math.sin(eff * Math.PI * 2 * c.swayFreq) * c.swayAmplitude;
          const op = eff > 0.85 ? Math.max(0, 1 - (eff - 0.85) / 0.15) : 1;
          g.save();
          g.translate(x, y);
          g.rotate(eff * c.rotationSpeed * Math.PI * 4);
          g.globalAlpha = op * 0.9;
          g.fillStyle = c.color;
          if (c.isRect) g.fillRect(-c.size / 2, -c.size / 4, c.size, c.size * 0.5);
          else {
            g.beginPath();
            for (let i = 0; i < 6; i++) {
              const a = (i / 6) * Math.PI * 2 - Math.PI / 6;
              const px = Math.cos(a) * c.size * 0.5, py = Math.sin(a) * c.size * 0.5;
              if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
            }
            g.closePath(); g.fill();
          }
          g.restore();
        }
        g.globalAlpha = 1;
      }
      // Contagem do número: de newLevel-1 até newLevel durante a entrada
      // (intervalo 0.4..1.0 dos 700 ms, como o _levelCountAnim do app).
      if (numEl) {
        const entryElapsed = elapsed - LEVEL_UP_TIMES.panelDelayMs;
        const f = Math.min(1, Math.max(0, (entryElapsed / LEVEL_UP_TIMES.entryMs - 0.4) / 0.6));
        const easedF = 1 - Math.pow(1 - f, 3);
        numEl.textContent = String(Math.round((lv - 1) + easedF));
      }
      if (elapsed < LEVEL_UP_TIMES.confettiMs) rafId = raf(frame);
    };
    rafId = raf(frame);
  } else if (numEl) {
    numEl.textContent = String(lv);
  }

  // Saída automática ~3,7 s após o início (200 ms de espera + 3500 ms
  // visível), como no app.
  later(close, LEVEL_UP_TIMES.autoCloseMs);
  return close;
}
