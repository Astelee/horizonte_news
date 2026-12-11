// Avatares animados Premium do portal — espelho de
// lib/config/premium_avatars_config.dart (fonte única de verdade no app)
// + lib/widgets/premium_avatars.dart (CustomPainters) +
// lib/screens/premium_avatar_gallery_screen.dart (galeria + equipar).
//
// São 22 avatares DESENHADOS EM CÓDIGO no app (6 PRO + 16 ULTRA). Aqui cada
// um é um PORTE FIEL do CustomPainter do app para canvas 2D (arquivo
// premium-avatars-art.js): mesmas formas, cores, constantes e controladores
// de animação (duração/reverse). A exibição prioriza o avatar Premium
// equipado sobre foto/iniciais (app_avatar.dart UserAvatarDisplay), e só vale
// enquanto a assinatura está ativa (xp_service.dart:168 anula o equipado
// quando o Premium acaba — aqui, isPremiumActive).
// ES module, sem dependências de DOM no topo: o catálogo e o modelo são
// testáveis em Node; só renderPremiumAvatarCanvas/paint* tocam o DOM.
import { esc } from './render.js';
import { isPremiumActive } from './name-style.js';
import * as F from './firebase.js';
import { paintPremiumAvatar } from './premium-avatars-art.js';

// ── Catálogo (ordem = ordem de exibição da galeria do app) ────────────────
export const PREMIUM_AVATARS = [
  { id: 'novaAurora', key: 'premium_nova_aurora', name: 'Nova Aurora', description: 'Núcleo pulsante envolto em anéis de plasma laranja.', gradient: ['#FF6B00', '#FFD54F'], accent: '#FF8C3A', minTier: 'pro' },
  { id: 'fenixEletrica', key: 'premium_fenix_eletrica', name: 'Fênix Elétrica', description: 'Asas de energia que se recompõem em looping contínuo.', gradient: ['#FF3D00', '#FFC400'], accent: '#FF5722', minTier: 'pro' },
  { id: 'loboEspectral', key: 'premium_lobo_espectral', name: 'Lobo Espectral', description: 'Silhueta fantasmagórica com névoa fria em movimento.', gradient: ['#37474F', '#90A4AE'], accent: '#B0BEC5', minTier: 'pro' },
  { id: 'cristalQuantico', key: 'premium_cristal_quantico', name: 'Cristal Quântico', description: 'Poliedro facetado girando com refrações de luz.', gradient: ['#00E5FF', '#7C4DFF'], accent: '#40C4FF', minTier: 'pro' },
  { id: 'aguiaSolar', key: 'premium_aguia_solar', name: 'Águia Solar', description: 'Silhueta em voo com um sol pulsante ao fundo.', gradient: ['#FFC400', '#FF6D00'], accent: '#FFD740', minTier: 'pro' },
  { id: 'serpenteAurora', key: 'premium_serpente_aurora', name: 'Serpente Aurora', description: 'Fita luminosa serpenteante em espiral hipnótica.', gradient: ['#00BFA5', '#7C4DFF'], accent: '#64FFDA', minTier: 'pro' },
  { id: 'fenixCelestial', key: 'premium_fenix_celestial', name: 'Fênix Celestial', description: 'Penas de luz branca e dourada erguendo-se aos céus.', gradient: ['#FFFFFF', '#FFD700'], accent: '#FFE082', minTier: 'ultra' },
  { id: 'dragaoOnix', key: 'premium_dragao_onix', name: 'Dragão Ônix', description: 'Escamas negras entalhadas com fumaça violeta pulsante.', gradient: ['#1A0033', '#9C27B0'], accent: '#D500F9', minTier: 'ultra' },
  { id: 'coroaImperial', key: 'premium_coroa_imperial', name: 'Coroa Imperial', description: 'Joia real suspensa girando sobre um trono de luz.', gradient: ['#4A148C', '#FFD700'], accent: '#FFC107', minTier: 'ultra' },
  { id: 'tigreNeon', key: 'premium_tigre_neon', name: 'Tigre Neon', description: 'Listras cibernéticas rosa e ciano em pulso urbano.', gradient: ['#FF1744', '#00E5FF'], accent: '#FF4081', minTier: 'ultra' },
  { id: 'rainhaGelo', key: 'premium_rainha_gelo', name: 'Rainha do Gelo', description: 'Cristais de gelo em rotação sobre uma coroa congelada.', gradient: ['#E1F5FE', '#01579B'], accent: '#80DEEA', minTier: 'ultra' },
  { id: 'panteraMistica', key: 'premium_pantera_mistica', name: 'Pantera Mística', description: 'Silhueta ágil com olhos violeta e névoa arcana.', gradient: ['#120024', '#7C4DFF'], accent: '#B388FF', minTier: 'ultra' },
  { id: 'fenixOuroRosa', key: 'premium_fenix_ouro_rosa', name: 'Fênix Ouro Rosa', description: 'Plumagem metálica rosé que brilha a cada batida de asa.', gradient: ['#F8BBD0', '#EEA6A0'], accent: '#FFCDD2', minTier: 'ultra' },
  { id: 'golemMagma', key: 'premium_golem_magma', name: 'Golem de Magma', description: 'Rocha vulcânica com rachaduras incandescentes pulsando.', gradient: ['#1A0000', '#FF3D00'], accent: '#FF6E40', minTier: 'ultra' },
  { id: 'deusaEstelar', key: 'premium_deusa_estelar', name: 'Deusa Estelar', description: 'Constelação viva girando em véu de poeira cósmica.', gradient: ['#1A237E', '#E0E0FF'], accent: '#9FA8FF', minTier: 'ultra' },
  { id: 'leaoDouradoReal', key: 'premium_leao_dourado_real', name: 'Leão Dourado Real', description: 'Juba solar flamejante ao redor de um olhar imponente.', gradient: ['#FFB300', '#8D4E00'], accent: '#FFD54F', minTier: 'ultra' },
  { id: 'orquideaLunar', key: 'premium_orquidea_lunar', name: 'Orquídea Lunar', description: 'Pétalas lilás desabrochando sob um brilho prateado.', gradient: ['#CE93D8', '#4A148C'], accent: '#E1BEE7', minTier: 'ultra' },
  { id: 'borboletaCristal', key: 'premium_borboleta_cristal', name: 'Borboleta de Cristal', description: 'Asas translúcidas com veios de luz batendo suavemente.', gradient: ['#80DEEA', '#F48FB1'], accent: '#B2EBF2', minTier: 'ultra' },
  { id: 'florCerejeira', key: 'premium_flor_cerejeira', name: 'Flor de Cerejeira', description: 'Pétalas rosadas flutuando em espiral ao vento.', gradient: ['#FFCDD2', '#F06292'], accent: '#FFF0F3', minTier: 'ultra' },
  { id: 'coracaoAurora', key: 'premium_coracao_aurora', name: 'Coração Aurora', description: 'Núcleo em forma de coração pulsando em tons pastel.', gradient: ['#F8BBD0', '#CE93D8'], accent: '#FFCDE0', minTier: 'ultra' },
  { id: 'penaCisne', key: 'premium_pena_cisne', name: 'Pena de Cisne', description: 'Plumagem branca e leve flutuando sobre névoa suave.', gradient: ['#FFFFFF', '#B3E5FC'], accent: '#E1F5FE', minTier: 'ultra' },
  { id: 'jardimZafira', key: 'premium_jardim_zafira', name: 'Jardim Zafira', description: 'Flores azuis brilhantes desabrochando em ciclo contínuo.', gradient: ['#64B5F6', '#1A237E'], accent: '#90CAF9', minTier: 'ultra' },
];

export const premiumAvatarByKey = (key) => PREMIUM_AVATARS.find((a) => a.key === key) || null;
export const premiumAvatarById = (id) => PREMIUM_AVATARS.find((a) => a.id === id) || null;

const TIER_RANK = { none: 0, pro: 1, ultra: 2 };
/** Trava client-side por tier (igual à galeria do app): PRO equipa os 6
 *  da coleção original; ULTRA equipa os 22. Sem assinatura, nada equipa. */
export const canEquipPremiumAvatar = (def, tier) => !!def && (TIER_RANK[tier] || 0) > 0 && (TIER_RANK[tier] || 0) >= (TIER_RANK[def.minTier] || 0);

/** Avatar Premium vigente para exibição: equipado + assinatura ativa +
 *  tier suficiente (o app anula o equipado quando o Premium acaba). */
export function activePremiumAvatarFor({ equippedKey = null, xp = null, tier = null } = {}) {
  const def = premiumAvatarByKey(equippedKey);
  if (!def) return null;
  const t = tier || (xp ? (isPremiumActive(xp) ? xp.premiumTier : 'none') : 'none');
  if (!canEquipPremiumAvatar(def, t)) return null;
  return def;
}

/** Equipa (ou desequipa, com key null) um avatar Premium. Trava de tier
 *  client-side; a gravação é feita por `save` (padrão:
 *  F.setEquippedPremiumAvatar). Lança erro se bloqueado/desconhecido/sem
 *  usuário — quem chama só muda o estado local depois que resolve. */
export async function equipPremiumAvatar({ key = null, tier = 'none', uid, save = F.setEquippedPremiumAvatar } = {}) {
  if (!uid) { const e = new Error('no-user'); e.code = 'no-user'; throw e; }
  if (key != null) {
    const def = premiumAvatarByKey(key);
    if (!def) { const e = new Error('avatar-unknown'); e.code = 'avatar-unknown'; throw e; }
    if (!canEquipPremiumAvatar(def, tier)) { const e = new Error('avatar-locked'); e.code = 'avatar-locked'; throw e; }
  }
  await save(uid, key);
  return key;
}

/** Modelo da galeria: itens com trava/equipado + textos do banner por tier. */
export function buildPremiumAvatarsModel({ tier = 'none', equippedKey = null } = {}) {
  const items = PREMIUM_AVATARS.map((def) => ({
    def, canEquip: canEquipPremiumAvatar(def, tier), isEquipped: equippedKey === def.key,
  }));
  const banner = tier === 'ultra'
    ? { title: 'Você é ULTRA!', subtitle: 'Toque em um avatar para equipá-lo — inclusive os 16 exclusivos ULTRA.' }
    : tier === 'pro'
      ? { title: 'Você é assinante!', subtitle: 'Toque em um avatar para equipá-lo. Os avatares com selo ULTRA pedem upgrade para o plano ULTRA.' }
      : { title: 'Exclusivo para assinantes', subtitle: 'Visualize à vontade. Assine o Premium para equipar os avatares animados — e o ULTRA libera 16 avatares exclusivos.' };
  return { items, banner, tier, equippedKey };
}

// ── Arte em canvas (porte fiel dos CustomPainters do app) ───────────────────
/** Quadro usado quando não há animação (movimento reduzido / primeiro quadro). */
export const PAV_STATIC_MS = 1500;

/** Pinta um avatar Premium num canvas. O avatar é um disco de `size` px que
 *  preenche o canvas INTEIRO (como o `ClipOval(SizedBox(size))` do app, sem
 *  borda nem anel): `opts.ms` é o relógio em milissegundos que alimenta os
 *  AnimationControllers do porte (premium-avatars-art.js). */
export function renderPremiumAvatarCanvas(canvas, def, opts = {}) {
  if (!canvas || !def) return;
  const size = Number.isFinite(opts?.size) && opts.size > 0 ? opts.size : 96;
  const dpr = Math.min(typeof window !== 'undefined' && window.devicePixelRatio ? window.devicePixelRatio : 1, 2);
  const px = Math.round(size * dpr);
  // Só redimensiona quando muda (redimensionar limpa e custa a cada quadro).
  if (canvas.width !== px) canvas.width = px;
  if (canvas.height !== px) canvas.height = px;
  if (canvas.style) { canvas.style.width = `${size}px`; canvas.style.height = `${size}px`; }
  const g = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
  if (!g) return;
  if (typeof g.setTransform === 'function') g.setTransform(px / size, 0, 0, px / size, 0, 0);
  if (typeof g.clearRect === 'function') g.clearRect(0, 0, size, size);
  paintPremiumAvatar(g, def.id, size, opts?.ms ?? PAV_STATIC_MS);
}

/** Canvas de um avatar Premium (para avatarHtml e para a galeria). */
export function premiumAvatarCanvasHtml(def, size = 96) {
  if (!def) return '';
  return `<canvas data-premium-avatar="${esc(def.key)}" data-premium-size="${size}" width="${size}" height="${size}" aria-hidden="true"></canvas>`;
}

/** Pinta todos os canvas[data-premium-avatar] de um elemento (mesmo
 *  padrão de paintPetCanvases). Sem canvas, não faz nada. */
export function paintPremiumAvatarCanvases(root) {
  if (!root || !root.querySelectorAll) return;
  root.querySelectorAll('canvas[data-premium-avatar]').forEach((cv) => {
    try {
      const def = premiumAvatarByKey(cv.dataset.premiumAvatar);
      if (!def) return;
      renderPremiumAvatarCanvas(cv, def, { size: Number(cv.dataset.premiumSize) || 96 });
    } catch { /* arte indisponível: mantém o avatar sem desenho */ }
  });
}

// ── Animação (um único rAF global, molde de startPetAnim/stopPetAnim) ──────
// Como a galeria do app anima os 22 simultaneamente, o portal usa UM loop
// para todos os canvas[data-premium-avatar] do documento. O relógio é o
// próprio `now` do rAF (ms): cada avatar deriva dele os seus controladores
// (repeat / repeat(reverse)) com as MESMAS durações do app. Cada chamada
// re-coleta os canvas (as telas re-montam o DOM) e só redesenha os visíveis
// (IntersectionObserver; sem ele, todos). Limitado a ~30 quadros/s (como os
// efeitos de nome) para não pesar com 22 canvases e blur. Com movimento
// reduzido, desenha um quadro estático e não liga o loop; com a aba oculta,
// pausa o desenho mas mantém o loop para retomar sozinho.
export const PAV_FRAME_MS = 33;
let pavAnimRaf = 0;
let pavAnimRoots = new Set();
let pavObserver = null;
let pavLastDraw = -Infinity;

function pavReducedMotion() {
  try {
    if (typeof matchMedia === 'function') return matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
  } catch { /* segue animando */ }
  return false;
}

function pavDocHidden() {
  return typeof document !== 'undefined' && document.hidden === true;
}

function pavCollect() {
  const targets = [];
  for (const root of pavAnimRoots) {
    if (!root || typeof root.querySelectorAll !== 'function') continue;
    for (const cv of root.querySelectorAll('canvas[data-premium-avatar]')) {
      const def = premiumAvatarByKey(cv.dataset?.premiumAvatar);
      if (!def) continue;
      targets.push({ cv, def, size: Number(cv.dataset?.premiumSize) || 96 });
      if (pavObserver && typeof cv.isConnected === 'boolean' && cv.isConnected) pavObserver.observe(cv);
      else if (pavObserver && typeof cv.isConnected !== 'boolean') pavObserver.observe(cv);
    }
  }
  return targets;
}

function pavDraw(targets, ms) {
  for (const { cv, def, size } of targets) {
    // Canvas removido do DOM ou fora da tela: pula (o IO atualiza a flag).
    if (typeof cv.isConnected === 'boolean' && !cv.isConnected) continue;
    if (cv.__pavVisible === false) continue;
    try { renderPremiumAvatarCanvas(cv, def, { size, ms }); } catch { /* mantém o quadro anterior */ }
  }
}

export function stopPremiumAvatarAnim() {
  if (pavAnimRaf) {
    if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(pavAnimRaf);
    pavAnimRaf = 0;
  }
  if (pavObserver) { pavObserver.disconnect(); pavObserver = null; }
  pavAnimRoots = new Set();
}

/** Liga o loop de animação dos avatares Premium (chamar após cada
 *  render; a montagem anterior é parada). Sem canvas, não faz nada. */
export function startPremiumAvatarAnim(root) {
  stopPremiumAvatarAnim();
  const doc = typeof document !== 'undefined' ? document : null;
  const scope = root || doc;
  if (!scope || typeof scope.querySelectorAll !== 'function') return;
  pavAnimRoots.add(scope);
  if (typeof IntersectionObserver === 'function') {
    pavObserver = new IntersectionObserver((entries) => {
      for (const e of entries) e.target.__pavVisible = e.isIntersecting;
    });
  }
  const targets = pavCollect();
  if (!targets.length) return;
  pavDraw(targets, PAV_STATIC_MS);
  if (pavReducedMotion()) return;
  if (typeof requestAnimationFrame !== 'function') return;
  pavLastDraw = -Infinity;
  const loop = (now) => {
    pavAnimRaf = 0;
    const t = now || 0;
    if (!pavDocHidden() && t - pavLastDraw >= PAV_FRAME_MS) {
      pavLastDraw = t;
      pavDraw(pavCollect(), t);
    }
    pavAnimRaf = requestAnimationFrame(loop);
  };
  pavAnimRaf = requestAnimationFrame(loop);
}

const CROWN_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8l4 4 5-6 5 6 4-4v9H3z" fill="currentColor"/></svg>';
const LOCK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4" fill="none" stroke="currentColor" stroke-width="2"/></svg>';

/** Pílula de ação do card (app: EQUIPAR / EQUIPADO / ULTRA / PREMIUM).
 *  Equipada leva o check circular accent + glow (CSS .pav__state). */
export function pillHtml({ isEquipped = false, canEquip = false, tier = 'none' } = {}) {
  if (isEquipped) return '<span class="pav__check">✓</span>EQUIPADO';
  if (canEquip) return 'EQUIPAR';
  return `${LOCK_SVG}${tier === 'none' ? 'PREMIUM' : 'ULTRA'}`;
}

// ── Galeria (/avatares-premium) ────────────────────────────────────────────
export const PREMIUM_AVATARS_CSS = `
.pav h1{font-size:20px;margin:4px 0 4px}
.pav__banner{padding:14px 16px;border-radius:14px;background:rgba(255,138,0,.08);border:1px solid rgba(255,138,0,.35);margin:12px 0 16px}
.pav__banner strong{display:block;font-size:15px;margin-bottom:2px}
.pav__banner p{margin:0;color:var(--tx2,#b4b4b4);font-size:13px;line-height:1.4}
.pav__grid{display:grid;grid-template-columns:1fr 1fr;gap:14px}
.pav__card{position:relative;display:flex;flex-direction:column;align-items:center;gap:6px;padding:16px 10px 12px;border-radius:16px;background:var(--card,#0f0f0f);border:1.5px solid var(--line,#222);text-align:center;cursor:pointer;font:inherit;color:inherit;width:100%}
.pav__card:hover{border-color:rgba(255,138,0,.5)}
.pav__card--equipped{border-color:#ff8a00;box-shadow:0 0 16px rgba(255,138,0,.25)}
.pav__card--locked{opacity:.55;cursor:default}
.pav__card canvas{border-radius:50%}
.pav__name{font-weight:800;font-size:14px}
.pav__desc{color:var(--mute,#8a8a8a);font-size:12px;line-height:1.35;min-height:32px}
.pav__seal{position:absolute;top:8px;left:8px;display:inline-flex;align-items:center;gap:3px;padding:3px 8px;border-radius:999px;background:linear-gradient(#F2B705, #E08E00);color:#000;font-size:10px;font-weight:900;letter-spacing:.5px;border:1.4px solid #000;box-shadow:0 0 8px rgba(242,183,5,.55)}
.pav__seal svg{width:10px;height:10px}
.pav__lock{position:absolute;top:8px;right:8px;width:22px;height:22px;display:flex;align-items:center;justify-content:center;border-radius:50%;background:rgba(0,0,0,.6);color:#fff}
.pav__lock svg{width:12px;height:12px}
.pav__state{display:inline-flex;align-items:center;gap:5px;padding:5px 12px;border:1px solid #ff8a00;border-radius:20px;font-size:10px;font-weight:800;letter-spacing:.5px;color:#ff8a00;min-height:15px}
.pav__card--equipped .pav__state{background:rgba(255,138,0,.15);box-shadow:0 0 10px rgba(255,138,0,.35)}
.pav__state .pav__check{display:inline-flex;align-items:center;justify-content:center;width:14px;height:14px;border-radius:50%;background:#ff8a00;color:#000;font-size:10px;font-weight:900}
.pav__card--locked .pav__state{color:var(--mute,#8a8a8a);border-color:var(--line,#333)}
.pav__state svg{width:10px;height:10px}
.pav__msg{margin-top:14px;font-size:13px;color:#4caf50}
.pav__msg.is-err{color:#ff5252}
`;

let cssInjected = false;
function ensureCss(doc) {
  if (cssInjected || !doc) return;
  if (doc.getElementById && doc.getElementById('premium-avatars-css')) { cssInjected = true; return; }
  const style = doc.createElement('style');
  style.id = 'premium-avatars-css';
  style.textContent = PREMIUM_AVATARS_CSS;
  doc.head.appendChild(style);
  cssInjected = true;
}

/** Monta a galeria de avatares Premium em host.$app. Devolve cleanup. */
export async function mountPremiumAvatarsPage(host) {
  const { $app, setMeta, current } = host;
  setMeta({ title: 'Avatares Premium', description: 'Avatares animados exclusivos para assinantes do Horizonte News.', path: '/avatares-premium' });
  if (typeof document !== 'undefined') ensureCss(document);
  $app.innerHTML = `<div class="wrap narrow pav"><h1>Avatares Premium</h1><div class="skel skel--row"></div><div class="skel skel--row"></div><div class="skel skel--row"></div></div>`;

  let user = null, xp = null;
  try { user = await F.currentUser(); } catch { /* segue como visitante */ }
  if (user) { try { xp = await F.getXpProfile(user.uid); } catch { /* segue sem perfil */ } }
  if (!current()) return () => {};

  const tier = xp ? (isPremiumActive(xp) ? xp.premiumTier : 'none') : 'none';
  let equippedKey = tier !== 'none' ? (xp?.equippedPremiumAvatarId || null) : null;
  const model = buildPremiumAvatarsModel({ tier, equippedKey });

/** Pílula de ação do card (app: EQUIPAR / EQUIPADO / ULTRA / PREMIUM).
 *  Equipada leva o check circular accent + glow (CSS .pav__state). */
  const cardHtml = (item) => {
    const { def, canEquip, isEquipped } = item;
    const seal = def.minTier === 'ultra' ? `<span class="pav__seal">${CROWN_SVG}ULTRA</span>` : '';
    const lock = canEquip ? '' : `<span class="pav__lock" aria-hidden="true">${LOCK_SVG}</span>`;
    return `<button type="button" class="pav__card${isEquipped ? ' pav__card--equipped' : ''}${canEquip ? '' : ' pav__card--locked'}" data-avatar-key="${esc(def.key)}" ${canEquip ? '' : 'aria-disabled="true"'}>`
      + `${seal}${lock}${premiumAvatarCanvasHtml(def, 78)}`
      + `<span class="pav__name">${esc(def.name)}</span><span class="pav__desc">${esc(def.description)}</span>`
      + `<span class="pav__state">${pillHtml({ isEquipped, canEquip, tier })}</span></button>`;
  };

  $app.innerHTML = `<div class="wrap narrow pav">
    <nav class="crumbs" aria-label="Você está em"><a href="/" data-link>Início</a><a href="/perfil" data-link>Meu Perfil</a><span>Avatares Premium</span></nav>
    <h1>Avatares Premium</h1>
    <div class="pav__banner"><strong>${esc(model.banner.title)}</strong><p>${esc(model.banner.subtitle)}</p></div>
    ${tier === 'none' ? `<p><a class="btn" href="/premium" data-link>Ver planos Premium</a></p>` : ''}
    <div class="pav__grid">${model.items.map(cardHtml).join('')}</div>
    <p class="pav__msg" id="pav-msg" role="status" aria-live="polite"></p>
  </div>`;
  paintPremiumAvatarCanvases($app);
  startPremiumAvatarAnim($app);

  const say = (text, err = false) => {
    const el = document.getElementById('pav-msg');
    if (!el) return;
    el.textContent = text || '';
    el.classList.toggle('is-err', err);
  };

  const onClick = async (e) => {
    const card = e.target.closest('[data-avatar-key]');
    if (!card) return;
    const key = card.dataset.avatarKey;
    const def = premiumAvatarByKey(key);
    if (!def || !user) return;
    if (!canEquipPremiumAvatar(def, tier)) { say('Este avatar precisa do plano ULTRA.', true); return; }
    const wasEquipped = equippedKey === key;
    card.disabled = true;
    try {
      await equipPremiumAvatar({ key: wasEquipped ? null : key, tier, uid: user.uid });
      equippedKey = wasEquipped ? null : key;
      say(wasEquipped ? 'Avatar removido.' : `${def.name} equipado!`);
      // Repinta só os estados (sem re-montar a página nem duplicar listeners).
      $app.querySelectorAll('[data-avatar-key]').forEach((c) => {
        const isEq = c.dataset.avatarKey === equippedKey;
        c.classList.toggle('pav__card--equipped', isEq);
        const state = c.querySelector('.pav__state');
        if (state) {
          const d = premiumAvatarByKey(c.dataset.avatarKey);
          state.innerHTML = pillHtml({ isEquipped: isEq, canEquip: canEquipPremiumAvatar(d, tier), tier });
        }
      });
    } catch {
      say('Não foi possível equipar agora. Tente novamente.', true);
    } finally {
      card.disabled = false;
    }
  };
  $app.addEventListener('click', onClick);
  return () => {
    $app.removeEventListener('click', onClick);
    // Para o loop da galeria e religa o loop global do documento, para
    // o avatar equipado do cabeçalho continuar animando.
    stopPremiumAvatarAnim();
    startPremiumAvatarAnim();
  };
}