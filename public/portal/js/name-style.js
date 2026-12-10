// Personalizar nome do assinante no portal — espelha NameStyleScreen,
// name_style_config.dart e name_effects.dart do app.
//
// O estilo fica salvo em users_xp/{uid}.nameStyle:
//   { color: '<id>', effects: ['glow','particles',...], intensity: 'subtle'|'normal'|'intense' }
// e só vale para assinatura vigente (pro/ultra sem expiração vencida) — a
// mesma regra de premiumTierFromData do app. Sem assinatura, o nome volta
// ao visual padrão mesmo com o campo gravado.
//
// Módulo ES puro na importação (sem DOM global): o DOM só aparece em
// openNameStyleSelector / paintNameCanvases. A prévia do seletor usa as
// MESMAS funções de render do nome exibido (styledNameHtml +
// paintNameCanvases), então o que aparece na prévia é o que todo mundo vê.
import { esc } from './render.js';
import { CONFIG } from './config.js';
import * as F from './firebase.js';

// ── Catálogo (cópia exata do app) ────────────────────────────────────────
export const NAME_COLORS = [
  { id: 'blue', label: 'Azul', primary: '#4C8DFF', secondary: '#A5D0FF' },
  { id: 'gold', label: 'Dourado', primary: '#FFC94D', secondary: '#FF9A1F' },
  { id: 'purple', label: 'Roxo', primary: '#B77CFF', secondary: '#E3C6FF' },
  { id: 'red', label: 'Vermelho', primary: '#FF5252', secondary: '#FFA48A' },
  { id: 'green', label: 'Verde', primary: '#3DDC84', secondary: '#BBF7D0' },
  { id: 'pink', label: 'Rosa', primary: '#FF6FB5', secondary: '#FFC0DF' },
  { id: 'cyan', label: 'Ciano', primary: '#2DE2E6', secondary: '#B2FBFF' },
];

const SVG = (inner) => `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;

export const EFFECTS = [
  {
    id: 'glow',
    label: 'Brilho pulsante',
    hint: 'Aura de luz que respira ao redor do nome.',
    icon: SVG('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
  },
  {
    id: 'gradient',
    label: 'Gradiente animado',
    hint: 'Cores que deslizam pelas letras.',
    icon: SVG('<path d="M12 2.7s6.5 7 6.5 11.3a6.5 6.5 0 0 1-13 0C5.5 9.7 12 2.7 12 2.7z"/>'),
  },
  {
    id: 'particles',
    label: 'Partículas',
    hint: 'Faíscas que sobem e brilham.',
    icon: SVG('<path d="M12 3l1.8 4.7L18.5 9l-4.7 1.8L12 15.5l-1.8-4.7L5.5 9l4.7-1.3z"/><path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z"/>'),
  },
  {
    id: 'lightning',
    label: 'Raios de energia',
    hint: 'Descargas rápidas de energia.',
    icon: SVG('<path d="M13 2L4.5 13.5H11L10 22l8.5-11.5H12z"/>'),
  },
];

export const INTENSITIES = [
  { id: 'subtle', label: 'Discreta', factor: 0.6 },
  { id: 'normal', label: 'Normal', factor: 1.0 },
  { id: 'intense', label: 'Intensa', factor: 1.6 },
];

const EFFECT_IDS = new Set(EFFECTS.map((e) => e.id));
const FALLBACK_COLOR_ID = 'gold';

export const colorById = (id) => NAME_COLORS.find((c) => c.id === id) || NAME_COLORS.find((c) => c.id === FALLBACK_COLOR_ID);
export const intensityById = (id) => INTENSITIES.find((i) => i.id === id) || INTENSITIES.find((i) => i.id === 'normal');
const intensityFactor = (style) => intensityById(style?.intensity).factor;

// Semente determinística por nome (dois nomes não ficam sincronizados).
export function nameSeed(name) {
  let h = 5381;
  const s = String(name ?? '');
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h || 1;
}

export function prefersReducedMotion() {
  try {
    return typeof window !== 'undefined' && !!window.matchMedia
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch { return false; }
}

// ── Assinatura (regra do app: premiumTierFromData) ────────────────────────
// premiumExpiresAt pode vir como Timestamp do Firestore (.toDate()), Date,
// número (ms) ou {seconds} — trate todos. Ausente = sem expiração.
export function premiumExpiresAtMs(xp) {
  const v = xp?.premiumExpiresAt;
  if (v == null) return null;
  if (typeof v?.toDate === 'function') {
    const d = v.toDate();
    return d instanceof Date && !Number.isNaN(d.getTime()) ? d.getTime() : null;
  }
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.getTime();
  if (typeof v === 'number') return v;
  if (typeof v === 'string') {
    const t = Date.parse(v);
    return Number.isNaN(t) ? null : t;
  }
  if (typeof v === 'object') {
    if (typeof v.seconds === 'number') {
      return v.seconds * 1000 + (typeof v.nanoseconds === 'number' ? Math.floor(v.nanoseconds / 1e6) : 0);
    }
    if (typeof v._seconds === 'number') return v._seconds * 1000;
  }
  return null;
}

export function isPremiumActive(xp, now = Date.now()) {
  if (!xp || (xp.premiumTier !== 'pro' && xp.premiumTier !== 'ultra')) return false;
  const exp = premiumExpiresAtMs(xp);
  return exp == null || exp > now;
}

// Decisão pura: o seletor só abre para assinante ativo.
export const canOpenNameStyleSelector = (xp) => isPremiumActive(xp);

// ── Leitura / gravação do estilo ──────────────────────────────────────────
// parseNameStyle(raw, xp): raw = mapa users_xp.nameStyle, xp = doc cru de
// users_xp. Devolve null sem assinatura vigente ou sem estilo gravado.
// Cor desconhecida → gold; efeitos desconhecidos → ignorados; intensidade
// desconhecida → normal (igual a NameStyle.fromMap do app).
export function parseNameStyle(raw, xp) {
  if (!isPremiumActive(xp)) return null;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const effects = [];
  if (Array.isArray(raw.effects)) {
    for (const id of raw.effects) {
      if (typeof id === 'string' && EFFECT_IDS.has(id) && !effects.includes(id)) effects.push(id);
    }
  }
  // Ordem canônica (a de NameEffect.values no app).
  effects.sort((a, b) => EFFECTS.findIndex((e) => e.id === a) - EFFECTS.findIndex((e) => e.id === b));
  return {
    colorId: colorById(typeof raw.color === 'string' ? raw.color : null).id,
    effects,
    intensity: intensityById(typeof raw.intensity === 'string' ? raw.intensity : null).id,
  };
}

// Formato gravado em users_xp/{uid}.nameStyle (igual a NameStyle.toMap):
// ids de efeitos ORDENADOS.
export function styleToMap(style) {
  if (!style) return null;
  const list = style.effects instanceof Set ? [...style.effects] : (style.effects || []);
  const ids = list.filter((id) => EFFECT_IDS.has(id));
  ids.sort();
  return {
    color: colorById(style.colorId).id,
    effects: ids,
    intensity: intensityById(style.intensity).id,
  };
}

export function sameNameStyle(a, b) {
  if (a == null || b == null) return a == null && b == null;
  if (a.colorId !== b.colorId || a.intensity !== b.intensity) return false;
  const ea = new Set(a.effects || []);
  const eb = new Set(b.effects || []);
  if (ea.size !== eb.size) return false;
  for (const id of ea) if (!eb.has(id)) return false;
  return true;
}

// ── Render do nome ────────────────────────────────────────────────────────
// styledNameHtml(name, style): escapa o nome; sem estilo → <span> simples.
// Com estilo: cor primária, classes de efeito e, para partículas/raios,
// <canvas> sobre o nome (desenhado por paintNameCanvases).
export function styledNameHtml(name, style) {
  const safe = esc(name ?? '');
  if (!style) return `<span class="ns-name">${safe}</span>`;
  const color = colorById(style.colorId);
  const f = intensityFactor(style);
  const effects = new Set([...(style.effects instanceof Set ? style.effects : (style.effects || []))].filter((id) => EFFECT_IDS.has(id)));
  const reduced = prefersReducedMotion();
  const vars = `--ns-primary:${color.primary};--ns-secondary:${color.secondary};--ns-f:${f}`;
  const classes = ['ns-name'];
  if (effects.has('glow')) classes.push('ns-fx-glow');
  if (effects.has('gradient')) classes.push('ns-fx-gradient');
  // Gradiente: velocidade 26+16*f px/s no app; duração estimada para um
  // trecho de ~120 px (o CSS anima background-position de 0 a 200%).
  let textStyle = `color:${color.primary};`;
  if (effects.has('gradient')) {
    const dur = (120 / (26 + 16 * f)).toFixed(2);
    textStyle = `color:transparent;background-image:linear-gradient(90deg, ${color.primary}, ${color.secondary}, ${color.primary});background-size:200% 100%;-webkit-background-clip:text;background-clip:text;--ns-grad-dur:${dur}s;`;
  }
  const text = `<span class="${classes.join(' ')}" style="${vars};${textStyle}">${safe}</span>`;
  const canvasEffects = ['particles', 'lightning'].filter((id) => effects.has(id));
  if (reduced || canvasEffects.length === 0) return text;
  const canvases = canvasEffects
    .map((id) => `<canvas class="ns-fx-canvas" data-ns-effect="${id}" aria-hidden="true"></canvas>`)
    .join('');
  return `<span class="ns-name-wrap" data-ns-seed="${nameSeed(name ?? '')}" data-ns-factor="${f}" data-ns-secondary="${color.secondary}" style="${vars}">${text}${canvases}</span>`;
}

// ── Motor de canvas (espelha name_effects.dart) ───────────────────────────
// UM único relógio compartilhado (~30 fps, throttle ~33 ms); para sozinho
// quando nenhum nome animado está visível. O tempo só cresce (nunca volta
// ao zero), então as animações não dão salto quando o relógio recomeça.
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return [255, 255, 255];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// Cor interpolada secondary → branco 0.55 (como no app).
function tintWhite(hex, t) {
  const [r, g, b] = hexToRgb(hex);
  const mix = (c) => Math.round(c + (255 - c) * t);
  return `rgb(${mix(r)},${mix(g)},${mix(b)})`;
}

function drawParticles(ctx, w, h, t, seed, f, secondary) {
  const count = Math.min(9, Math.max(3, Math.round(5 * f))); // (5*f), 3–9
  const tint = tintWhite(secondary, 0.55);
  for (let i = 0; i < count; i++) {
    const r = mulberry32(seed * 1009 + i * 7919 + 13);
    const x0 = r();
    const phase = r();
    const speed = 0.16 + r() * 0.22; // ciclos por segundo
    const baseSize = 0.9 + r() * 1.3;
    const wobble = r() * Math.PI * 2;
    const p = (((t * speed + phase) % 1) + 1) % 1;
    const fade = Math.sin(p * Math.PI); // nasce, brilha, some
    const twinkle = 0.65 + 0.35 * Math.sin(t * 6 + wobble);
    const alpha = Math.min(1, Math.max(0, fade * twinkle));
    if (alpha < 0.03) continue;
    const x = x0 * w + Math.sin(t * 1.6 + wobble) * 2;
    const y = h * (1.05 - 1.2 * p); // sobe pelo nome
    const s = baseSize * (0.8 + 0.3 * f);
    ctx.fillStyle = tint;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(x, y, s * 0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.globalAlpha = alpha * 0.85;
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(x - s * 1.7, y); ctx.lineTo(x + s * 1.7, y);
    ctx.moveTo(x, y - s * 1.7); ctx.lineTo(x, y + s * 1.7);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function drawLightning(ctx, w, h, t, seed, f, secondary) {
  const bolts = Math.min(4, Math.max(1, Math.round(2 * f))); // (2*f), 1–4
  for (let i = 0; i < bolts; i++) {
    const rate = 1.25 + i * 0.37;
    const tt = t * rate + i * 0.61;
    const slot = Math.floor(tt);
    const u = tt - slot; // 0..1 dentro do slot
    if (u > 0.3) continue; // só pisca nos primeiros ~30% do slot
    const k = u / 0.3;
    const flicker = 0.65 + 0.35 * Math.sin(k * 24);
    const alpha = Math.abs(Math.sin(k * Math.PI) * flicker);
    if (alpha < 0.05) continue;
    const r = mulberry32(seed * 977 + i * 131 + slot * 7);
    const startX = r() * w;
    const fromTop = r() >= 0.5;
    const dirY = fromTop ? 1 : -1;
    const startY = fromTop ? -1.5 : h + 1.5;
    const length = h * (0.55 + r() * 0.6);
    const segments = 4;
    const pts = [[startX, startY]];
    let x = startX;
    let y = startY;
    for (let s = 0; s < segments; s++) {
      x += (r() - 0.5) * h * 0.95;
      y += dirY * length / segments;
      pts.push([Math.min(w + 4, Math.max(-4, x)), y]);
    }
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = secondary;
    ctx.globalAlpha = alpha * 0.5;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    pts.forEach(([px, py], idx) => (idx ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.globalAlpha = alpha;
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    pts.forEach(([px, py], idx) => (idx ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

const live = new Map(); // wrapper -> { seed, factor, secondary, canvases: [{el, effect}] }
let rafId = null;
let retryId = null; // verificação lenta quando tudo está oculto (ver tick)
let lastFrameAt = 0;
let clockBase = 0;
let clockStartedAt = 0;
let clockSeconds = 0;

function drawWrapper(wrap, st, t) {
  const w = wrap.clientWidth;
  const h = wrap.clientHeight;
  if (!w || !h) return;
  const dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
  for (const c of st.canvases) {
    const canvas = c.el;
    const pw = Math.round(w * dpr);
    const ph = Math.round(h * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (c.effect === 'particles') drawParticles(ctx, w, h, t, st.seed, st.factor, st.secondary);
    else if (c.effect === 'lightning') drawLightning(ctx, w, h, t, st.seed, st.factor, st.secondary);
  }
}

function tick(now) {
  rafId = null;
  if (now - lastFrameAt < 33) { // ~30 fps
    rafId = requestAnimationFrame(tick);
    return;
  }
  lastFrameAt = now;
  clockSeconds = clockBase + (now - clockStartedAt) / 1000;
  let anyVisible = false;
  for (const [wrap, st] of [...live.entries()]) {
    if (!wrap.isConnected) { live.delete(wrap); continue; }
    if (wrap.getClientRects().length === 0) continue; // fora da tela / oculto
    anyVisible = true;
    drawWrapper(wrap, st, clockSeconds);
  }
  if (live.size === 0 || !anyVisible) {
    clockBase = clockSeconds; // o tempo não volta ao zero
    // Antes: o loop morria aqui sem agendar nada — e a seção de
    // comentários nasce recolhida (.cm-body hidden), então os raios e
    // as partículas nunca voltavam quando o usuário expandia. Agora
    // reagenda uma verificação lenta: quando algum wrapper voltar a
    // ficar visível, o desenho retoma sozinho.
    if (live.size > 0 && retryId == null) {
      retryId = setTimeout(() => {
        retryId = null;
        rafId = requestAnimationFrame(tick);
      }, 250);
    }
    return; // loop parado; paintNameCanvases recomeça quando preciso
  }
  rafId = requestAnimationFrame(tick);
}

function clearRetry() {
  if (retryId != null) {
    clearTimeout(retryId);
    retryId = null;
  }
}

function startLoop() {
  if (rafId != null || live.size === 0) return;
  clearRetry();
  clockStartedAt = performance.now();
  lastFrameAt = 0;
  rafId = requestAnimationFrame(tick);
}

// Registra os nomes animados dentro de root (padrão: document) e liga o
// relógio compartilhado. Devolve quantos nomes animados estão registrados.
export function paintNameCanvases(root) {
  const doc = root || (typeof document !== 'undefined' ? document : null);
  if (!doc || typeof doc.querySelectorAll !== 'function') return 0;
  if (prefersReducedMotion()) return 0;
  for (const wrap of doc.querySelectorAll('.ns-name-wrap[data-ns-seed]')) {
    if (live.has(wrap)) continue;
    const canvases = [...wrap.querySelectorAll('canvas.ns-fx-canvas')]
      .map((el) => ({ el, effect: el.getAttribute('data-ns-effect') }))
      .filter((c) => c.effect === 'particles' || c.effect === 'lightning');
    if (!canvases.length) continue;
    live.set(wrap, {
      seed: Number(wrap.getAttribute('data-ns-seed')) || 1,
      factor: Number(wrap.getAttribute('data-ns-factor')) || 1,
      secondary: wrap.getAttribute('data-ns-secondary') || '#FFFFFF',
      canvases,
    });
  }
  if (live.size > 0) startLoop();
  return live.size;
}

export function stopNameCanvases() {
  if (rafId != null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
  clearRetry();
  clockBase = clockSeconds;
  live.clear();
}

// ── Seletor (modal) ───────────────────────────────────────────────────────
// openNameStyleSelector({ displayName, xp, uid, onSaved }): cria o modal no
// document.body e devolve a função de fechar. Sem assinatura vigente o
// seletor NÃO abre — mostra o convite do Premium. Salvar chama
// F.setNameStyle e onSaved em caso de sucesso; erro de save mostra
// mensagem no modal, nunca silencioso.
const RESTORE_CONFIRM = 'Seu nome volta ao visual padrão, sem cor nem efeitos. Você pode personalizar de novo quando quiser.';
const SAVE_ERROR = 'Não foi possível salvar. Tente novamente.';
const RESTORE_ERROR = 'Não foi possível restaurar. Tente novamente.';
const NOT_PREMIUM_ERROR = 'A personalização do nome é exclusiva para assinantes.';

export function openNameStyleSelector({ displayName, xp, uid, onSaved } = {}) {
  if (typeof document === 'undefined') return null;
  const name = displayName || 'Usuário';
  const overlay = document.createElement('div');
  overlay.className = 'ns-modal-overlay';
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey, true);
    overlay.remove();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey, true);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });

  // ── Sem Premium: só o convite, sem o seletor ──
  if (!canOpenNameStyleSelector(xp)) {
    overlay.innerHTML = `<div class="ns-modal" role="dialog" aria-modal="true" aria-label="Personalizar nome">
      <div class="ns-modal-head"><span class="ns-modal-title">PERSONALIZAR NOME</span><button type="button" class="ns-close" data-ns-action="close" aria-label="Fechar">×</button></div>
      <div class="ns-modal-body">
        <p class="ns-invite-text">A personalização do nome é exclusiva para assinantes Horizonte News PRO e ULTRA. Assine no app para escolher a cor do seu nome e efeitos como brilho, gradiente, partículas e raios.</p>
        <a class="ns-btn ns-btn-primary ns-invite-btn" href="${esc(CONFIG.playStoreUrl)}" target="_blank" rel="noopener">Ver planos no app</a>
      </div>
    </div>`;
    overlay.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-ns-action="close"]');
      if (btn) close();
    });
    document.body.appendChild(overlay);
    return close;
  }

  // ── Seletor ──
  const clone = (s) => (s ? { colorId: s.colorId, effects: [...s.effects], intensity: s.intensity } : null);
  let saved = parseNameStyle(xp?.nameStyle, xp); // gravado (null = padrão)
  let draft = clone(saved); // rascunho da prévia (null = padrão)
  let saving = false;
  let error = '';

  const base = () => draft ?? { colorId: 'gold', effects: [], intensity: 'normal' };
  const dirty = () => !sameNameStyle(draft, saved);
  const canSave = () => dirty() && draft != null && !saving;
  const canRestore = () => (saved != null || draft != null) && !saving;
  const reduced = prefersReducedMotion();

  function render() {
    const b = base();
    const hasEffects = b.effects.length > 0;
    overlay.innerHTML = `<div class="ns-modal" role="dialog" aria-modal="true" aria-label="Personalizar nome">
      <div class="ns-modal-head"><span class="ns-modal-title">PERSONALIZAR NOME</span><button type="button" class="ns-close" data-ns-action="close" aria-label="Fechar">×</button></div>
      <div class="ns-preview">
        <div class="ns-preview-top"><span class="ns-preview-label">PRÉVIA</span><span class="ns-preview-state">${draft ? 'Ao vivo' : 'Visual padrão'}</span></div>
        <div class="ns-preview-name">${styledNameHtml(name, draft)}</div>
        <div class="ns-preview-sub"><span>Comentários e ranking</span><span class="ns-preview-small">${styledNameHtml(name, draft)}</span></div>
        ${reduced && hasEffects ? '<p class="ns-preview-note">Animações reduzidas estão ativas no seu aparelho: a prévia aparece parada.</p>' : ''}
      </div>
      <div class="ns-modal-body">
        <section class="ns-section">
          <h3 class="ns-section-title">COR</h3>
          <p class="ns-section-sub">A cor principal do seu nome.</p>
          <div class="ns-swatches">${NAME_COLORS.map((c) => {
            const sel = b.colorId === c.id;
            return `<button type="button" class="ns-swatch${sel ? ' ns-selected' : ''}" data-ns-action="color" data-ns-value="${c.id}" aria-pressed="${sel}" aria-label="${esc(c.label)}" style="--ns-sw:linear-gradient(135deg, ${c.primary}, ${c.secondary})">${sel ? '<span class="ns-check">✓</span>' : ''}<span class="ns-swatch-label">${esc(c.label)}</span></button>`;
          }).join('')}</div>
        </section>
        <section class="ns-section">
          <h3 class="ns-section-title">EFEITOS</h3>
          <p class="ns-section-sub">Toque em mais de um para combinar.</p>
          <div class="ns-tiles">${EFFECTS.map((e) => {
            const sel = b.effects.includes(e.id);
            return `<button type="button" class="ns-tile${sel ? ' ns-selected' : ''}" data-ns-action="effect" data-ns-value="${e.id}" aria-pressed="${sel}">
              <span class="ns-tile-icon">${e.icon}</span>
              <span class="ns-tile-text"><span class="ns-tile-label">${esc(e.label)}</span><span class="ns-tile-hint">${esc(e.hint)}</span></span>
              <span class="ns-tile-check">${sel ? '✓' : ''}</span>
            </button>`;
          }).join('')}</div>
        </section>
        <section class="ns-section">
          <h3 class="ns-section-title">INTENSIDADE</h3>
          <p class="ns-section-sub">Tamanho do brilho, quantidade de faíscas e velocidade.</p>
          <div class="ns-intensity-row">${INTENSITIES.map((it) => {
            const sel = hasEffects && b.intensity === it.id;
            return `<button type="button" class="ns-intensity${sel ? ' ns-selected' : ''}" data-ns-action="intensity" data-ns-value="${it.id}" ${hasEffects ? '' : 'disabled'} aria-pressed="${sel}">${esc(it.label)}</button>`;
          }).join('')}</div>
          ${hasEffects ? '' : '<p class="ns-section-note">Escolha pelo menos um efeito para ajustar a intensidade.</p>'}
        </section>
        ${error ? `<p class="ns-error" role="alert">${esc(error)}</p>` : ''}
      </div>
      <div class="ns-bottom-bar">
        <button type="button" class="ns-btn ns-btn-ghost" data-ns-action="restore" ${canRestore() ? '' : 'disabled'}>Restaurar padrão</button>
        <button type="button" class="ns-btn ns-btn-primary" data-ns-action="save" ${canSave() ? '' : 'disabled'}>${saving ? 'Salvando…' : 'Salvar'}</button>
      </div>
    </div>`;
    const preview = overlay.querySelector('.ns-preview');
    if (preview) paintNameCanvases(preview);
  }

  async function doSave() {
    if (!canSave() || saving) return;
    if (!uid) { error = SAVE_ERROR; render(); return; }
    if (!canOpenNameStyleSelector(xp)) { error = NOT_PREMIUM_ERROR; render(); return; }
    saving = true;
    error = '';
    render();
    try {
      await F.setNameStyle(uid, styleToMap(draft));
      const done = clone(draft);
      saved = done;
      close();
      if (typeof onSaved === 'function') onSaved(done);
    } catch {
      saving = false;
      error = SAVE_ERROR;
      render();
    }
  }

  async function doRestore() {
    if (saving) return;
    // Nada gravado ainda: só descarta o rascunho, sem ir ao Firestore.
    if (saved == null) {
      draft = null;
      error = '';
      render();
      return;
    }
    if (typeof window !== 'undefined' && typeof window.confirm === 'function'
      && !window.confirm(`Restaurar padrão?\n\n${RESTORE_CONFIRM}`)) return;
    saving = true;
    error = '';
    render();
    try {
      await F.clearNameStyle(uid);
      saved = null;
      draft = null;
      saving = false;
      render();
      if (typeof onSaved === 'function') onSaved(null);
    } catch {
      saving = false;
      error = RESTORE_ERROR;
      render();
    }
  }

  overlay.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-ns-action]');
    if (!btn || btn.disabled) return;
    const action = btn.getAttribute('data-ns-action');
    const value = btn.getAttribute('data-ns-value');
    if (action === 'close') return close();
    if (action === 'color') {
      const b = base();
      draft = { ...b, colorId: value };
      error = '';
      render();
    } else if (action === 'effect') {
      const b = base();
      const next = new Set(b.effects);
      if (next.has(value)) next.delete(value);
      else next.add(value);
      draft = { ...b, effects: [...next] };
      error = '';
      render();
    } else if (action === 'intensity') {
      if (!base().effects.length) return;
      const b = base();
      draft = { ...b, intensity: value };
      error = '';
      render();
    } else if (action === 'save') {
      void doSave();
    } else if (action === 'restore') {
      void doRestore();
    }
  });

  document.body.appendChild(overlay);
  render();
  return close;
}
