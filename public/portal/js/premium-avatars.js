// Avatares animados Premium do portal — espelho de
// lib/config/premium_avatars_config.dart (fonte única de verdade no app)
// + lib/widgets/premium_avatars.dart (CustomPainters) +
// lib/screens/premium_avatar_gallery_screen.dart (galeria + equipar).
//
// São 22 avatares DESENHADOS EM CÓDIGO no app (6 PRO + 16 ULTRA). Aqui
// cada um é recriado de forma SIMPLIFICADA em canvas (mesma decisão dos
// pets em pets-art.js): mesmo gradiente, mesma cor de destaque e um
// motivo reconhecível por avatar — não uma cópia pixel a pixel dos
// CustomPainters do app. A exibição prioriza o avatar Premium equipado
// sobre foto/iniciais (app_avatar.dart UserAvatarDisplay), e só vale
// enquanto a assinatura está ativa (xp_service.dart:168 anula o equipado
// quando o Premium acaba — aqui, isPremiumActive).
// ES module, sem dependências de DOM no topo: o catálogo e o modelo são
// testáveis em Node; só renderPremiumAvatarCanvas/paint* tocam o DOM.
import { esc } from './render.js';
import { isPremiumActive } from './name-style.js';
import * as F from './firebase.js';

// ── Catálogo (ordem = ordem de exibição da galeria do app) ────────────────
export const PREMIUM_AVATARS = [
  { id: 'novaAurora', key: 'premium_nova_aurora', name: 'Nova Aurora', description: 'Núcleo pulsante envolto em anéis de plasma laranja.', gradient: ['#FF6B00', '#FFD54F'], accent: '#FF8C3A', minTier: 'pro', motif: 'core' },
  { id: 'fenixEletrica', key: 'premium_fenix_eletrica', name: 'Fênix Elétrica', description: 'Asas de energia que se recompõem em looping contínuo.', gradient: ['#FF3D00', '#FFC400'], accent: '#FF5722', minTier: 'pro', motif: 'flame' },
  { id: 'loboEspectral', key: 'premium_lobo_espectral', name: 'Lobo Espectral', description: 'Silhueta fantasmagórica com névoa fria em movimento.', gradient: ['#37474F', '#90A4AE'], accent: '#B0BEC5', minTier: 'pro', motif: 'moon' },
  { id: 'cristalQuantico', key: 'premium_cristal_quantico', name: 'Cristal Quântico', description: 'Poliedro facetado girando com refrações de luz.', gradient: ['#00E5FF', '#7C4DFF'], accent: '#40C4FF', minTier: 'pro', motif: 'crystal' },
  { id: 'aguiaSolar', key: 'premium_aguia_solar', name: 'Águia Solar', description: 'Silhueta em voo com um sol pulsante ao fundo.', gradient: ['#FFC400', '#FF6D00'], accent: '#FFD740', minTier: 'pro', motif: 'sun' },
  { id: 'serpenteAurora', key: 'premium_serpente_aurora', name: 'Serpente Aurora', description: 'Fita luminosa serpenteante em espiral hipnótica.', gradient: ['#00BFA5', '#7C4DFF'], accent: '#64FFDA', minTier: 'pro', motif: 'wave' },
  { id: 'fenixCelestial', key: 'premium_fenix_celestial', name: 'Fênix Celestial', description: 'Penas de luz branca e dourada erguendo-se aos céus.', gradient: ['#FFFFFF', '#FFD700'], accent: '#FFE082', minTier: 'ultra', motif: 'flame' },
  { id: 'dragaoOnix', key: 'premium_dragao_onix', name: 'Dragão Ônix', description: 'Escamas negras entalhadas com fumaça violeta pulsante.', gradient: ['#1A0033', '#9C27B0'], accent: '#D500F9', minTier: 'ultra', motif: 'eye' },
  { id: 'coroaImperial', key: 'premium_coroa_imperial', name: 'Coroa Imperial', description: 'Joia real suspensa girando sobre um trono de luz.', gradient: ['#4A148C', '#FFD700'], accent: '#FFC107', minTier: 'ultra', motif: 'crown' },
  { id: 'tigreNeon', key: 'premium_tigre_neon', name: 'Tigre Neon', description: 'Listras cibernéticas rosa e ciano em pulso urbano.', gradient: ['#FF1744', '#00E5FF'], accent: '#FF4081', minTier: 'ultra', motif: 'stripes' },
  { id: 'rainhaGelo', key: 'premium_rainha_gelo', name: 'Rainha do Gelo', description: 'Cristais de gelo em rotação sobre uma coroa congelada.', gradient: ['#E1F5FE', '#01579B'], accent: '#80DEEA', minTier: 'ultra', motif: 'snow' },
  { id: 'panteraMistica', key: 'premium_pantera_mistica', name: 'Pantera Mística', description: 'Silhueta ágil com olhos violeta e névoa arcana.', gradient: ['#120024', '#7C4DFF'], accent: '#B388FF', minTier: 'ultra', motif: 'eyes' },
  { id: 'fenixOuroRosa', key: 'premium_fenix_ouro_rosa', name: 'Fênix Ouro Rosa', description: 'Plumagem metálica rosé que brilha a cada batida de asa.', gradient: ['#F8BBD0', '#EEA6A0'], accent: '#FFCDD2', minTier: 'ultra', motif: 'flame' },
  { id: 'golemMagma', key: 'premium_golem_magma', name: 'Golem de Magma', description: 'Rocha vulcânica com rachaduras incandescentes pulsando.', gradient: ['#1A0000', '#FF3D00'], accent: '#FF6E40', minTier: 'ultra', motif: 'crack' },
  { id: 'deusaEstelar', key: 'premium_deusa_estelar', name: 'Deusa Estelar', description: 'Constelação viva girando em véu de poeira cósmica.', gradient: ['#1A237E', '#E0E0FF'], accent: '#9FA8FF', minTier: 'ultra', motif: 'stars' },
  { id: 'leaoDouradoReal', key: 'premium_leao_dourado_real', name: 'Leão Dourado Real', description: 'Juba solar flamejante ao redor de um olhar imponente.', gradient: ['#FFB300', '#8D4E00'], accent: '#FFD54F', minTier: 'ultra', motif: 'mane' },
  { id: 'orquideaLunar', key: 'premium_orquidea_lunar', name: 'Orquídea Lunar', description: 'Pétalas lilás desabrochando sob um brilho prateado.', gradient: ['#CE93D8', '#4A148C'], accent: '#E1BEE7', minTier: 'ultra', motif: 'flower' },
  { id: 'borboletaCristal', key: 'premium_borboleta_cristal', name: 'Borboleta de Cristal', description: 'Asas translúcidas com veios de luz batendo suavemente.', gradient: ['#80DEEA', '#F48FB1'], accent: '#B2EBF2', minTier: 'ultra', motif: 'butterfly' },
  { id: 'florCerejeira', key: 'premium_flor_cerejeira', name: 'Flor de Cerejeira', description: 'Pétalas rosadas flutuando em espiral ao vento.', gradient: ['#FFCDD2', '#F06292'], accent: '#FFF0F3', minTier: 'ultra', motif: 'petals' },
  { id: 'coracaoAurora', key: 'premium_coracao_aurora', name: 'Coração Aurora', description: 'Núcleo em forma de coração pulsando em tons pastel.', gradient: ['#F8BBD0', '#CE93D8'], accent: '#FFCDE0', minTier: 'ultra', motif: 'heart' },
  { id: 'penaCisne', key: 'premium_pena_cisne', name: 'Pena de Cisne', description: 'Plumagem branca e leve flutuando sobre névoa suave.', gradient: ['#FFFFFF', '#B3E5FC'], accent: '#E1F5FE', minTier: 'ultra', motif: 'feather' },
  { id: 'jardimZafira', key: 'premium_jardim_zafira', name: 'Jardim Zafira', description: 'Flores azuis brilhantes desabrochando em ciclo contínuo.', gradient: ['#64B5F6', '#1A237E'], accent: '#90CAF9', minTier: 'ultra', motif: 'bloom' },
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

// ── Arte em canvas (simplificada, padrão pets-art.js) ───────────────────────
const TAU = Math.PI * 2;

function hexRgb(h) {
  return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
}
function rgba(h, a) {
  const [r, g, b] = hexRgb(h);
  return `rgba(${r},${g},${b},${a})`;
}

/** Desenha o motivo do avatar no espaço normalizado [-1, 1]. `t` é 0..1
 *  (quadro da animação — o portal anima com rAF como os pets). */
export function drawPremiumAvatarMotif(g, def, t = 0) {
  const [g0, g1] = def.gradient;
  const acc = def.accent;
  const pulse = 0.9 + 0.1 * Math.sin(TAU * t);
  const circle = (x, y, r, fill) => { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fillStyle = fill; g.fill(); };
  const ring = (r, color, lw, a = 1) => {
    g.beginPath(); g.arc(0, 0, r, 0, TAU);
    g.strokeStyle = rgba(color, a); g.lineWidth = lw; g.stroke();
  };
  const star = (x, y, outer, inner, points, rot, fill) => {
    g.beginPath();
    for (let i = 0; i < points * 2; i++) {
      const r = i % 2 === 0 ? outer : inner;
      const a = (i / (points * 2)) * TAU + rot;
      const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
      if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
    }
    g.closePath(); g.fillStyle = fill; g.fill();
  };
  const petal = (x, y, rx, ry, rot, fill) => {
    g.save(); g.translate(x, y); g.rotate(rot);
    g.beginPath(); g.ellipse(0, 0, rx, ry, 0, 0, TAU); g.fillStyle = fill; g.fill();
    g.restore();
  };
  const flame = (x, y, h, w, cBot, cTop) => {
    g.beginPath();
    g.moveTo(x - w, y);
    g.bezierCurveTo(x - w * 1.1, y - h * 0.5, x - w * 0.2, y - h * 0.7, x, y - h);
    g.bezierCurveTo(x + w * 0.2, y - h * 0.7, x + w * 1.1, y - h * 0.5, x + w, y);
    g.quadraticCurveTo(x, y + w * 0.7, x - w, y);
    g.closePath();
    const gr = g.createLinearGradient(0, y, 0, y - h);
    gr.addColorStop(0, cBot); gr.addColorStop(1, cTop);
    g.fillStyle = gr; g.fill();
  };

  switch (def.motif) {
    case 'core': {
      circle(0, 0, 0.34 * pulse, rgba(g0, 0.9));
      circle(0, 0, 0.2 * pulse, rgba('#FFFFFF', 0.85));
      ring(0.52, acc, 0.05, 0.8);
      ring(0.68, g1, 0.03, 0.5);
      break;
    }
    case 'flame': {
      flame(-0.28, 0.45, 0.7, 0.2, g0, g1);
      flame(0.28, 0.45, 0.7, 0.2, g0, g1);
      flame(0, 0.55, 0.95, 0.26, g1, '#FFFFFF');
      break;
    }
    case 'moon': {
      g.beginPath(); g.arc(-0.1, -0.15, 0.42, 0, TAU); g.fillStyle = rgba(g1, 0.95); g.fill();
      g.beginPath(); g.arc(0.08, -0.28, 0.36, 0, TAU); g.fillStyle = rgba(g0, 1); g.fill();
      star(0.35, 0.35, 0.12, 0.05, 4, 0.4, rgba('#FFFFFF', 0.9));
      star(-0.4, 0.4, 0.08, 0.03, 4, 0.2, rgba(acc, 0.9));
      break;
    }
    case 'crystal': {
      g.beginPath();
      g.moveTo(0, -0.55); g.lineTo(0.42, 0); g.lineTo(0, 0.55); g.lineTo(-0.42, 0); g.closePath();
      const gr = g.createLinearGradient(0, -0.55, 0, 0.55);
      gr.addColorStop(0, g0); gr.addColorStop(1, g1);
      g.fillStyle = gr; g.fill();
      g.beginPath(); g.moveTo(0, -0.55); g.lineTo(0, 0.55); g.moveTo(-0.42, 0); g.lineTo(0.42, 0);
      g.strokeStyle = rgba('#FFFFFF', 0.7); g.lineWidth = 0.04; g.stroke();
      break;
    }
    case 'sun': {
      circle(0, -0.1, 0.3 * pulse, rgba(g0, 0.95));
      circle(0, -0.1, 0.18, rgba('#FFFFFF', 0.9));
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + t * 0.3;
        g.beginPath();
        g.moveTo(Math.cos(a) * 0.42, -0.1 + Math.sin(a) * 0.42);
        g.lineTo(Math.cos(a) * 0.58, -0.1 + Math.sin(a) * 0.58);
        g.strokeStyle = rgba(acc, 0.9); g.lineWidth = 0.05; g.lineCap = 'round'; g.stroke();
      }
      break;
    }
    case 'wave': {
      g.beginPath();
      for (let x = -0.7; x <= 0.7; x += 0.05) {
        const y = 0.25 * Math.sin(x * 4 + t * TAU * 2) - 0.1;
        if (x === -0.7) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.strokeStyle = rgba(acc, 0.95); g.lineWidth = 0.09; g.lineCap = 'round'; g.stroke();
      g.beginPath();
      for (let x = -0.7; x <= 0.7; x += 0.05) {
        const y = 0.25 * Math.sin(x * 4 + t * TAU * 2 + 1.2) + 0.3;
        if (x === -0.7) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.strokeStyle = rgba(g1, 0.8); g.lineWidth = 0.07; g.lineCap = 'round'; g.stroke();
      break;
    }
    case 'eye': {
      g.beginPath(); g.ellipse(0, 0, 0.55, 0.3, 0, 0, TAU);
      g.fillStyle = rgba('#FFFFFF', 0.95); g.fill();
      circle(0, 0, 0.17, rgba(acc, 1));
      circle(0, 0, 0.08, rgba('#000000', 0.9));
      circle(-0.06, -0.06, 0.04, rgba('#FFFFFF', 0.95));
      break;
    }
    case 'crown': {
      g.beginPath();
      g.moveTo(-0.5, 0.35); g.lineTo(-0.5, -0.15); g.lineTo(-0.25, 0.05); g.lineTo(0, -0.45);
      g.lineTo(0.25, 0.05); g.lineTo(0.5, -0.15); g.lineTo(0.5, 0.35); g.closePath();
      const gr = g.createLinearGradient(0, -0.45, 0, 0.35);
      gr.addColorStop(0, g1); gr.addColorStop(1, g0);
      g.fillStyle = gr; g.fill();
      circle(0, -0.55, 0.07, rgba(acc, 1));
      circle(-0.5, -0.25, 0.05, rgba(acc, 1));
      circle(0.5, -0.25, 0.05, rgba(acc, 1));
      break;
    }
    case 'stripes': {
      for (let i = -2; i <= 2; i++) {
        g.save(); g.translate(i * 0.28, 0); g.rotate(0.35);
        g.fillStyle = rgba(i % 2 === 0 ? g0 : g1, 0.9);
        g.fillRect(-0.07, -0.6, 0.14, 1.2);
        g.restore();
      }
      break;
    }
    case 'snow': {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU;
        g.beginPath();
        g.moveTo(0, 0); g.lineTo(Math.cos(a) * 0.55, Math.sin(a) * 0.55);
        g.strokeStyle = rgba('#FFFFFF', 0.95); g.lineWidth = 0.05; g.lineCap = 'round'; g.stroke();
        star(Math.cos(a) * 0.55, Math.sin(a) * 0.55, 0.1, 0.04, 4, a, rgba(acc, 0.9));
      }
      circle(0, 0, 0.12, rgba(acc, 1));
      break;
    }
    case 'eyes': {
      g.beginPath(); g.ellipse(-0.25, -0.1, 0.22, 0.13, -0.25, 0, TAU); g.fillStyle = rgba(acc, 1); g.fill();
      g.beginPath(); g.ellipse(0.25, -0.1, 0.22, 0.13, 0.25, 0, TAU); g.fillStyle = rgba(acc, 1); g.fill();
      circle(-0.25, -0.1, 0.05, rgba('#000000', 0.95));
      circle(0.25, -0.1, 0.05, rgba('#000000', 0.95));
      break;
    }
    case 'crack': {
      circle(0, 0, 0.5, rgba(g0, 0.95));
      g.beginPath();
      g.moveTo(-0.3, -0.4); g.lineTo(-0.1, -0.1); g.lineTo(-0.25, 0.15); g.lineTo(0.05, 0.35);
      g.moveTo(0.25, -0.35); g.lineTo(0.1, 0); g.lineTo(0.3, 0.2);
      g.strokeStyle = rgba(acc, 1); g.lineWidth = 0.06; g.lineCap = 'round'; g.stroke();
      break;
    }
    case 'stars': {
      star(0, -0.1, 0.45, 0.2, 5, -Math.PI / 2, rgba(g1, 0.95));
      star(0, -0.1, 0.28, 0.12, 5, -Math.PI / 2, rgba(acc, 0.9));
      star(0.45, 0.35, 0.1, 0.04, 4, 0.3, rgba('#FFFFFF', 0.9));
      star(-0.45, -0.4, 0.08, 0.03, 4, 0.1, rgba('#FFFFFF', 0.9));
      break;
    }
    case 'mane': {
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU + t * 0.2;
        const r = 0.42 + 0.08 * Math.sin(a * 3 + t * TAU);
        g.beginPath();
        g.moveTo(Math.cos(a) * 0.3, Math.sin(a) * 0.3);
        g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        g.strokeStyle = rgba(i % 2 === 0 ? g0 : g1, 0.9); g.lineWidth = 0.12; g.lineCap = 'round'; g.stroke();
      }
      circle(0, 0, 0.26, rgba(g1, 0.95));
      circle(-0.09, -0.03, 0.035, rgba('#000000', 0.9));
      circle(0.09, -0.03, 0.035, rgba('#000000', 0.9));
      break;
    }
    case 'flower': {
      for (let i = 0; i < 6; i++) petal(0, 0, 0.2, 0.42, (i / 6) * TAU, rgba(i % 2 === 0 ? g0 : g1, 0.9));
      circle(0, 0, 0.16, rgba(acc, 1));
      circle(0, 0, 0.08, rgba('#FFFFFF', 0.9));
      break;
    }
    case 'butterfly': {
      petal(-0.28, -0.2, 0.3, 0.2, -0.6, rgba(g0, 0.9));
      petal(0.28, -0.2, 0.3, 0.2, 0.6, rgba(g0, 0.9));
      petal(-0.24, 0.22, 0.22, 0.16, 0.5, rgba(g1, 0.9));
      petal(0.24, 0.22, 0.22, 0.16, -0.5, rgba(g1, 0.9));
      g.beginPath(); g.ellipse(0, 0, 0.07, 0.42, 0, 0, TAU); g.fillStyle = rgba(acc, 1); g.fill();
      break;
    }
    case 'petals': {
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU + t * 0.4;
        petal(Math.cos(a) * 0.3, Math.sin(a) * 0.3, 0.16, 0.1, a, rgba(g1, 0.85));
      }
      circle(0, 0, 0.14, rgba(acc, 1));
      break;
    }
    case 'heart': {
      g.beginPath();
      g.moveTo(0, 0.35);
      g.bezierCurveTo(-0.6, -0.1, -0.45, -0.55, 0, -0.25);
      g.bezierCurveTo(0.45, -0.55, 0.6, -0.1, 0, 0.35);
      g.closePath();
      const gr = g.createLinearGradient(0, -0.55, 0, 0.35);
      gr.addColorStop(0, g0); gr.addColorStop(1, g1);
      g.fillStyle = gr; g.fill();
      break;
    }
    case 'feather': {
      g.beginPath();
      g.moveTo(0, 0.55);
      g.quadraticCurveTo(0.5, 0.1, 0.15, -0.55);
      g.quadraticCurveTo(-0.25, -0.1, 0, 0.55);
      g.closePath();
      const gr = g.createLinearGradient(0, -0.55, 0, 0.55);
      gr.addColorStop(0, '#FFFFFF'); gr.addColorStop(1, g1);
      g.fillStyle = gr; g.fill();
      g.beginPath(); g.moveTo(0, 0.5); g.lineTo(0.08, -0.45);
      g.strokeStyle = rgba(acc, 0.9); g.lineWidth = 0.04; g.stroke();
      break;
    }
    case 'bloom': {
      for (let i = 0; i < 8; i++) petal(0, 0, 0.14, 0.34, (i / 8) * TAU, rgba(i % 2 === 0 ? g0 : g1, 0.85));
      circle(0, 0, 0.15, rgba('#FFFFFF', 0.95));
      circle(0, 0, 0.07, rgba(acc, 1));
      break;
    }
    default: {
      circle(0, 0, 0.3 * pulse, rgba(acc, 0.9));
      break;
    }
  }
}

/** Pinta um avatar Premium num canvas (fundo em gradiente + anel + motivo),
 *  no mesmo padrão de renderPetCanvas (pets-art.js). */
export function renderPremiumAvatarCanvas(canvas, def, opts = {}) {
  if (!canvas || !def) return;
  const size = Number.isFinite(opts?.size) && opts.size > 0 ? opts.size : 96;
  const dpr = Math.min(typeof window !== 'undefined' && window.devicePixelRatio ? window.devicePixelRatio : 1, 2);
  canvas.width = Math.round(size * dpr);
  canvas.height = Math.round(size * dpr);
  if (canvas.style) { canvas.style.width = `${size}px`; canvas.style.height = `${size}px`; }
  const g = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
  if (!g) return;
  if (typeof g.setTransform === 'function') g.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (typeof g.clearRect === 'function') g.clearRect(0, 0, size, size);
  // Fundo circular em gradiente + anel de destaque.
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, def.gradient[1]);
  grad.addColorStop(1, def.gradient[0]);
  g.beginPath(); g.arc(size / 2, size / 2, size / 2, 0, TAU); g.fillStyle = grad; g.fill();
  g.beginPath(); g.arc(size / 2, size / 2, size / 2 - 1, 0, TAU);
  g.strokeStyle = rgba(def.accent, 0.9); g.lineWidth = 2; g.stroke();
  // Motivo no espaço [-1, 1].
  g.save();
  g.translate(size / 2, size / 2);
  g.scale(size / 2.4, size / 2.4);
  drawPremiumAvatarMotif(g, def, opts?.time ?? 0);
  g.restore();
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
.pav__card--locked{opacity:.75;cursor:default}
.pav__card canvas{border-radius:50%}
.pav__name{font-weight:800;font-size:14px}
.pav__desc{color:var(--mute,#8a8a8a);font-size:12px;line-height:1.35;min-height:32px}
.pav__seal{position:absolute;top:8px;right:8px;padding:3px 8px;border-radius:999px;background:#7b1fa2;color:#fff;font-size:10px;font-weight:800;letter-spacing:.5px}
.pav__seal--pro{background:#2e5fe8}
.pav__state{font-size:12px;font-weight:800;color:#ff8a00;min-height:15px}
.pav__card--locked .pav__state{color:var(--mute,#8a8a8a)}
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

  const cardHtml = (item) => {
    const { def, canEquip, isEquipped } = item;
    const seal = def.minTier === 'ultra' ? '<span class="pav__seal">ULTRA</span>' : '';
    const state = isEquipped ? '✓ Equipado' : canEquip ? 'Toque para equipar' : (tier === 'none' ? 'Só para assinantes' : 'Só no plano ULTRA');
    return `<button type="button" class="pav__card${isEquipped ? ' pav__card--equipped' : ''}${canEquip ? '' : ' pav__card--locked'}" data-avatar-key="${esc(def.key)}" ${canEquip ? '' : 'aria-disabled="true"'}>`
      + `${seal}${premiumAvatarCanvasHtml(def, 96)}`
      + `<span class="pav__name">${esc(def.name)}</span><span class="pav__desc">${esc(def.description)}</span>`
      + `<span class="pav__state">${esc(state)}</span></button>`;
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
          state.textContent = isEq ? '✓ Equipado' : canEquipPremiumAvatar(d, tier) ? 'Toque para equipar' : (tier === 'none' ? 'Só para assinantes' : 'Só no plano ULTRA');
        }
      });
    } catch {
      say('Não foi possível equipar agora. Tente novamente.', true);
    } finally {
      card.disabled = false;
    }
  };
  $app.addEventListener('click', onClick);
  return () => { $app.removeEventListener('click', onClick); };
}
