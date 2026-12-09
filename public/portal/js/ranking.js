// Ranking do portal — pódio, barra "minha posição", partículas e pílulas.
// Espelha lib/screens/ranking_screen.dart (pódio _PodiumSpot, _MyPositionBar,
// _RankingParticlePainter) e lib/widgets/badge_widgets.dart (PetInline) +
// lib/widgets/frame_rarity_tag.dart (PetTag, o nome do pet em maiúsculas) +
// lib/widgets/subscriber_badge.dart (selo de assinante).
// ES module, sem dependências de DOM no topo: as funções puras são testáveis
// em Node; só startRankingParticles toca o DOM (canvas fixo atrás do conteúdo).
import { petById, fallbackForLevel } from './pets-data.js';
import { esc } from './render.js';
import { premiumExpiresAtMs } from './name-style.js';

/** Cores das medalhas do pódio do app: ouro, prata, bronze. */
export const MEDAL_COLORS = ['#FFD700', '#B0BEC5', '#CD7F32'];
/** Altura da coluna do pódio por posição (1º, 2º, 3º) — iguais ao app. */
export const PODIUM_HEIGHTS = [142, 110, 92];
/** Tamanho do avatar no pódio por posição (1º, 2º, 3º) — iguais ao app. */
export const PODIUM_AVATAR_SIZES = [76, 58, 52];

// ── Modelo puro ─────────────────────────────────────────────────────────────

/** Divide a lista já ordenada por XP em pódio (Top 3) e o restante (4º em diante). */
export function podiumModel(list = []) {
  const rows = Array.isArray(list) ? list : [];
  return {
    first: rows[0] || null,
    second: rows[1] || null,
    third: rows[2] || null,
    rest: rows.slice(3),
    total: rows.length,
  };
}

/** Posição do usuário logado para a barra fixa — só quando está no Top 100
 *  a partir do 4º lugar (igual ao app: `myIndex >= 3`). No pódio ou fora da
 *  lista, o app não mostra a barra: devolve null. */
export function myPositionModel(list = [], meUid) {
  if (!meUid) return null;
  const rows = Array.isArray(list) ? list : [];
  const idx = rows.findIndex((u) => u && u.uid === meUid);
  if (idx < 3) return null;
  return { user: rows[idx], rank: idx + 1 };
}

/** Tier Premium vigente do doc — mesma regra do app (premiumTierFromData):
 *  tier 'pro'/'ultra' e sem expiração ou expiração no futuro. 'none' em
 *  qualquer outro caso (sem tier, expirado ou dado inválido). */
export function activePremiumTier(doc, nowMs = Date.now()) {
  if (!doc || (doc.premiumTier !== 'pro' && doc.premiumTier !== 'ultra')) return 'none';
  const exp = premiumExpiresAtMs(doc);
  return exp == null || exp > nowMs ? doc.premiumTier : 'none';
}

// ── Pílulas ─────────────────────────────────────────────────────────────────

/** Selo de assinante — adaptação do SubscriberBadge do app (losango facetado
 *  dourado com aura pulsante; a varredura de brilho do CustomPainter vira um
 *  pulso em CSS, `.sub-badge`). */
export function subscriberBadgeHtml(size = 13) {
  return `<svg class="sub-badge" width="${size}" height="${size}" viewBox="0 0 24 24" role="img" aria-label="Assinante Premium"><path fill="currentColor" d="M12 1.5 22.5 12 12 22.5 1.5 12Z"/><path fill="#fff" opacity=".45" d="M12 6.5 17.5 12 12 17.5 6.5 12Z"/></svg>`;
}

/** PetInline do app: pílula com a cor do pet (fundo 10%, borda 45%, glow
 *  10%), miniatura do pet (22 px) e o nome do pet. O canvas é pintado por
 *  paintPetCanvases (pets.js), como nos demais canvas de pet do portal. */
export function petInlineHtml({ level = 1, petId = null } = {}) {
  const pet = petById(petId) || fallbackForLevel(level);
  return `<span class="pet-inline" style="--pet-c:${esc(pet.primary)}"><canvas data-pet-id="${esc(pet.id)}" data-pet-size="22" width="22" height="22" aria-hidden="true"></canvas><span>${esc(pet.name)}</span></span>`;
}

/** PetTag do app (o antigo FrameRarityTag): pílula só com o nome do pet em
 *  maiúsculas, na cor do pet — é o que aparece sob o nome no pódio. */
export function petTagHtml({ level = 1, petId = null } = {}) {
  const pet = petById(petId) || fallbackForLevel(level);
  return `<span class="pet-tag" style="--pet-c:${esc(pet.primary)}">${esc(pet.name.toUpperCase())}</span>`;
}

// ── Partículas de fogo ──────────────────────────────────────────────────────
// Espelham _RankingParticlePainter: 35 brasas subindo, laranja → vermelho,
// com um orbe laranja no topo. RNG com semente fixa (77, igual ao app), para
// o quadro ser determinístico e testável.

export const RANKING_PARTICLE_COUNT = 35;
const PARTICLE_CYCLE_MS = 10000; // igual ao _particleCtrl do app (10 s)

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Posição das brasas no instante t (0..1) do ciclo: {x, y, size, speed,
 *  opacity, phase, fire} em coordenadas 0..1. Pura e determinística. */
export function rankingParticlePoints(t = 0, count = RANKING_PARTICLE_COUNT) {
  const rng = mulberry32(77);
  const pts = [];
  for (let i = 0; i < count; i++) {
    const x = rng();
    const y = rng();
    const size = 0.5 + rng() * 1.6;
    const speed = 0.015 + rng() * 0.035;
    const opacity = 0.06 + rng() * 0.22;
    const phase = rng();
    const dy = 1 - ((y + t * speed + phase) % 1);
    const dx = x + 0.02 * Math.sin(t * 2 * Math.PI * 0.6 + phase * 6.28);
    pts.push({ x: dx, y: dy, size, speed, opacity, phase, fire: 1 - dy });
  }
  return pts;
}

/** Liga as partículas num canvas fixo (atrás do conteúdo da página).
 *  Devolve a função de parada (para o cleanup da rota). Sem movimento
 *  reduzido, desenha um quadro estático; sem canvas, não faz nada. */
export function startRankingParticles(canvas) {
  const noop = () => {};
  if (!canvas || typeof canvas.getContext !== 'function') return noop;
  const g = canvas.getContext('2d');
  if (!g) return noop;
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let raf = 0;
  let stopped = false;

  const resize = () => {
    const dpr = Math.min(typeof window !== 'undefined' && window.devicePixelRatio ? window.devicePixelRatio : 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();

  const draw = (t) => {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    g.clearRect(0, 0, w, h);
    // Orbe laranja no topo (15% da altura), igual ao do app.
    const orb = g.createRadialGradient(w / 2, h * 0.15, 0, w / 2, h * 0.15, w * 0.8);
    orb.addColorStop(0, 'rgba(255,107,0,.06)');
    orb.addColorStop(1, 'rgba(255,107,0,0)');
    g.fillStyle = orb;
    g.fillRect(0, 0, w, h);
    for (const p of rankingParticlePoints(t)) {
      const op = p.opacity * (0.5 + 0.5 * Math.sin(t * 2 * Math.PI * p.speed * 10 + p.phase));
      const green = Math.round(107 - 73 * p.fire); // laranja #FF6B00 → vermelho #FF2200
      g.fillStyle = `rgba(255,${green},0,${Math.max(0, Math.min(0.3, op))})`;
      g.beginPath();
      g.arc(p.x * w, p.y * h, p.size, 0, Math.PI * 2);
      g.fill();
    }
  };

  const loop = (now) => {
    raf = 0;
    if (stopped) return;
    draw(((now || 0) % PARTICLE_CYCLE_MS) / PARTICLE_CYCLE_MS);
    if (!document.hidden) raf = requestAnimationFrame(loop);
  };
  const onVis = () => { if (!document.hidden && !raf && !stopped && !reduce) raf = requestAnimationFrame(loop); };

  draw(0.3); // quadro estático imediato (também usado com movimento reduzido)
  if (!reduce) {
    raf = requestAnimationFrame(loop);
    document.addEventListener('visibilitychange', onVis);
  }
  window.addEventListener('resize', resize);
  return () => {
    stopped = true;
    if (raf) cancelAnimationFrame(raf);
    document.removeEventListener('visibilitychange', onVis);
    window.removeEventListener('resize', resize);
  };
}
