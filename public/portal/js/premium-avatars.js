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
  { id: 'novaAurora', key: 'premium_nova_aurora', name: 'Nova Aurora', description: 'Núcleo pulsante envolto em anéis de plasma laranja.', gradient: ['#FF6B00', '#FFD54F'], accent: '#FF8C3A', minTier: 'pro', bg: ['#2A0F00', '#000000'], motif: 'core' },
  { id: 'fenixEletrica', key: 'premium_fenix_eletrica', name: 'Fênix Elétrica', description: 'Asas de energia que se recompõem em looping contínuo.', gradient: ['#FF3D00', '#FFC400'], accent: '#FF5722', minTier: 'pro', bg: ['#2A0800', '#000000'], motif: 'flame' },
  { id: 'loboEspectral', key: 'premium_lobo_espectral', name: 'Lobo Espectral', description: 'Silhueta fantasmagórica com névoa fria em movimento.', gradient: ['#37474F', '#90A4AE'], accent: '#B0BEC5', minTier: 'pro', bg: ['#10151A', '#000000'], motif: 'moon' },
  { id: 'cristalQuantico', key: 'premium_cristal_quantico', name: 'Cristal Quântico', description: 'Poliedro facetado girando com refrações de luz.', gradient: ['#00E5FF', '#7C4DFF'], accent: '#40C4FF', minTier: 'pro', bg: ['#0A1A2A', '#000000'], motif: 'crystal' },
  { id: 'aguiaSolar', key: 'premium_aguia_solar', name: 'Águia Solar', description: 'Silhueta em voo com um sol pulsante ao fundo.', gradient: ['#FFC400', '#FF6D00'], accent: '#FFD740', minTier: 'pro', bg: ['#2A1400', '#000000'], motif: 'sun' },
  { id: 'serpenteAurora', key: 'premium_serpente_aurora', name: 'Serpente Aurora', description: 'Fita luminosa serpenteante em espiral hipnótica.', gradient: ['#00BFA5', '#7C4DFF'], accent: '#64FFDA', minTier: 'pro', bg: ['#04201C', '#000000'], motif: 'wave' },
  { id: 'fenixCelestial', key: 'premium_fenix_celestial', name: 'Fênix Celestial', description: 'Penas de luz branca e dourada erguendo-se aos céus.', gradient: ['#FFFFFF', '#FFD700'], accent: '#FFE082', minTier: 'ultra', bg: ['#1A1A2E', '#000000'], motif: 'flame' },
  { id: 'dragaoOnix', key: 'premium_dragao_onix', name: 'Dragão Ônix', description: 'Escamas negras entalhadas com fumaça violeta pulsante.', gradient: ['#1A0033', '#9C27B0'], accent: '#D500F9', minTier: 'ultra', bg: ['#1A0033', '#000000'], motif: 'eye' },
  { id: 'coroaImperial', key: 'premium_coroa_imperial', name: 'Coroa Imperial', description: 'Joia real suspensa girando sobre um trono de luz.', gradient: ['#4A148C', '#FFD700'], accent: '#FFC107', minTier: 'ultra', bg: ['#2A1050', '#000000'], motif: 'crown' },
  { id: 'tigreNeon', key: 'premium_tigre_neon', name: 'Tigre Neon', description: 'Listras cibernéticas rosa e ciano em pulso urbano.', gradient: ['#FF1744', '#00E5FF'], accent: '#FF4081', minTier: 'ultra', bg: ['#0D0221', '#000000'], motif: 'stripes' },
  { id: 'rainhaGelo', key: 'premium_rainha_gelo', name: 'Rainha do Gelo', description: 'Cristais de gelo em rotação sobre uma coroa congelada.', gradient: ['#E1F5FE', '#01579B'], accent: '#80DEEA', minTier: 'ultra', bg: ['#0A1E2E', '#000000'], motif: 'snow' },
  { id: 'panteraMistica', key: 'premium_pantera_mistica', name: 'Pantera Mística', description: 'Silhueta ágil com olhos violeta e névoa arcana.', gradient: ['#120024', '#7C4DFF'], accent: '#B388FF', minTier: 'ultra', bg: ['#14002B', '#000000'], motif: 'eyes' },
  { id: 'fenixOuroRosa', key: 'premium_fenix_ouro_rosa', name: 'Fênix Ouro Rosa', description: 'Plumagem metálica rosé que brilha a cada batida de asa.', gradient: ['#F8BBD0', '#EEA6A0'], accent: '#FFCDD2', minTier: 'ultra', bg: ['#2E1A22', '#120A0D'], motif: 'flame' },
  { id: 'golemMagma', key: 'premium_golem_magma', name: 'Golem de Magma', description: 'Rocha vulcânica com rachaduras incandescentes pulsando.', gradient: ['#1A0000', '#FF3D00'], accent: '#FF6E40', minTier: 'ultra', bg: ['#1A0500', '#000000'], motif: 'crack' },
  { id: 'deusaEstelar', key: 'premium_deusa_estelar', name: 'Deusa Estelar', description: 'Constelação viva girando em véu de poeira cósmica.', gradient: ['#1A237E', '#E0E0FF'], accent: '#9FA8FF', minTier: 'ultra', bg: ['#1A237E', '#05061A'], motif: 'stars' },
  { id: 'leaoDouradoReal', key: 'premium_leao_dourado_real', name: 'Leão Dourado Real', description: 'Juba solar flamejante ao redor de um olhar imponente.', gradient: ['#FFB300', '#8D4E00'], accent: '#FFD54F', minTier: 'ultra', bg: ['#3A1F00', '#000000'], motif: 'mane' },
  { id: 'orquideaLunar', key: 'premium_orquidea_lunar', name: 'Orquídea Lunar', description: 'Pétalas lilás desabrochando sob um brilho prateado.', gradient: ['#CE93D8', '#4A148C'], accent: '#E1BEE7', minTier: 'ultra', bg: ['#2A1A38', '#0F0A14'], motif: 'flower' },
  { id: 'borboletaCristal', key: 'premium_borboleta_cristal', name: 'Borboleta de Cristal', description: 'Asas translúcidas com veios de luz batendo suavemente.', gradient: ['#80DEEA', '#F48FB1'], accent: '#B2EBF2', minTier: 'ultra', bg: ['#14262B', '#0A1114'], motif: 'butterfly' },
  { id: 'florCerejeira', key: 'premium_flor_cerejeira', name: 'Flor de Cerejeira', description: 'Pétalas rosadas flutuando em espiral ao vento.', gradient: ['#FFCDD2', '#F06292'], accent: '#FFF0F3', minTier: 'ultra', bg: ['#2E1520', '#120A0E'], motif: 'petals' },
  { id: 'coracaoAurora', key: 'premium_coracao_aurora', name: 'Coração Aurora', description: 'Núcleo em forma de coração pulsando em tons pastel.', gradient: ['#F8BBD0', '#CE93D8'], accent: '#FFCDE0', minTier: 'ultra', bg: ['#2A1A24', '#120A10'], motif: 'heart' },
  { id: 'penaCisne', key: 'premium_pena_cisne', name: 'Pena de Cisne', description: 'Plumagem branca e leve flutuando sobre névoa suave.', gradient: ['#FFFFFF', '#B3E5FC'], accent: '#E1F5FE', minTier: 'ultra', bg: ['#1A2630', '#0A1014'], motif: 'feather' },
  { id: 'jardimZafira', key: 'premium_jardim_zafira', name: 'Jardim Zafira', description: 'Flores azuis brilhantes desabrochando em ciclo contínuo.', gradient: ['#64B5F6', '#1A237E'], accent: '#90CAF9', minTier: 'ultra', bg: ['#122238', '#080E18'], motif: 'bloom' },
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

/** Onda triangular 0→1→0 no ciclo (t em [0,1)): tri(0)=0, tri(0.5)=1. */
const tri = (t) => {
  const u = ((t % 1) + 1) % 1;
  return 1 - Math.abs(1 - 2 * u);
};

/** Desenha o motivo do avatar no espaço normalizado [-1, 1]. `t` é o ciclo
 *  LENTO 0..1 (~5,3 s: rotação, órbita, deriva) e `u` o ciclo RÁPIDO 0..1
 *  (~1,6 s: pulso, batida de asa, tremular) — espelho dos DOIS
 *  AnimationControllers que cada avatar do app usa (um lento de 3–10 s e
 *  um rápido de ~0,9–3,2 s). A PR #27 usava só `t`: além de o movimento
 *  ficar lento demais para perceber em 0,5 s, o ciclo único de 5 s
 *  sofria aliasing — dois quadros com 10 s de diferença eram idênticos
 *  (10 s = 2 ciclos exatos), que foi exatamente o 0,23% medido ao vivo.
 *  Os dois ciclos (5,3 s e 1,6 s) foram escolhidos para NÃO dividir os
 *  intervalos redondos de observação (6 s e 10 s): 10 s = 1,89 ciclos
 *  lentos e 6,25 rápidos; 6 s = 1,13 lentos e 3,75 rápidos — nenhum
 *  intervalo cai no mesmo quadro. `u`
 *  default = `t` (chamadas antigas com 3 argumentos continuam válidas).
 *  CADA motivo usa `t` e/ou `u` com amplitude para deslocar ≥ 2 px em
 *  0,5 s num canvas de 96 px — ver os testes de movimento visível. */
export function drawPremiumAvatarMotif(g, def, t = 0, u = t) {
  const [g0, g1] = def.gradient;
  const acc = def.accent;
  const pulse = 0.8 + 0.2 * tri(u); // pulso rápido (app: controlador rápido de ~1,4 s)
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
      ring(0.52 * pulse, acc, 0.05, 0.8);
      ring(0.68, g1, 0.03, 0.5);
      // Faíscas orbitando o núcleo (app: anéis de plasma em rotação):
      // volta completa por ciclo lento + segunda faísca oposta, maiores.
      circle(Math.cos(TAU * t) * 0.52, Math.sin(TAU * t) * 0.52, 0.06, rgba('#FFFFFF', 0.9));
      circle(Math.cos(TAU * t + Math.PI) * 0.52, Math.sin(TAU * t + Math.PI) * 0.52, 0.04, rgba(acc, 0.9));
      break;
    }
    case 'flame': {
      const fh = 0.75 + 0.35 * tri(u); // chama tremula rápido + balança
      const sway = 0.03 * Math.sin(TAU * u);
      flame(-0.28 + sway, 0.45, 0.7 * fh, 0.2, g0, g1);
      flame(0.28 - sway, 0.45, 0.7 * fh, 0.2, g0, g1);
      flame(0, 0.55, 0.95 * (0.75 + 0.35 * tri(u + 0.33)), 0.26, g1, '#FFFFFF');
      break;
    }
    case 'moon': {
      const tw = 0.7 + 0.5 * tri(u); // estrelas cintilam rápido
      g.beginPath(); g.arc(-0.1 + 0.08 * Math.cos(TAU * t), -0.15, 0.42, 0, TAU); g.fillStyle = rgba(g1, 0.95); g.fill();
      g.beginPath(); g.arc(0.08, -0.28, 0.36, 0, TAU); g.fillStyle = rgba(g0, 1); g.fill();
      star(0.35, 0.35, 0.12 * tw, 0.05, 4, 0.4, rgba('#FFFFFF', 0.9));
      star(-0.4, 0.4, 0.08 * tw, 0.03, 4, 0.2, rgba(acc, 0.9));
      // Poeira orbitando a lua (volta completa por ciclo lento).
      circle(Math.cos(TAU * t) * 0.55, Math.sin(TAU * t) * 0.55, 0.04, rgba('#FFFFFF', 0.8));
      break;
    }
    case 'crystal': {
      // App: rotação de 7 s + achatamento horizontal |cos| (0.35..1).
      // Portal: volta completa por ciclo lento + flip de largura.
      const rot = TAU * t;
      const sx = 0.35 + 0.65 * Math.abs(Math.cos(rot));
      g.save();
      g.rotate(rot);
      g.scale(sx, 1);
      g.beginPath();
      g.moveTo(0, -0.55); g.lineTo(0.42, 0); g.lineTo(0, 0.55); g.lineTo(-0.42, 0); g.closePath();
      const gr = g.createLinearGradient(0, -0.55, 0, 0.55);
      gr.addColorStop(0, g0); gr.addColorStop(1, g1);
      g.fillStyle = gr; g.fill();
      g.beginPath(); g.moveTo(0, -0.55); g.lineTo(0, 0.55); g.moveTo(-0.42, 0); g.lineTo(0.42, 0);
      g.strokeStyle = rgba('#FFFFFF', 0.7); g.lineWidth = 0.04; g.stroke();
      g.restore();
      // Brilho rápido orbitando o cristal.
      circle(Math.cos(TAU * u) * 0.3, Math.sin(TAU * u) * 0.3, 0.04, rgba('#FFFFFF', 0.8));
      break;
    }
    case 'sun': {
      circle(0, -0.1, 0.3 * pulse, rgba(g0, 0.95));
      circle(0, -0.1, 0.18, rgba('#FFFFFF', 0.9));
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + TAU * t; // raios giram: volta/ciclo lento
        g.beginPath();
        g.moveTo(Math.cos(a) * 0.42, -0.1 + Math.sin(a) * 0.42);
        g.lineTo(Math.cos(a) * 0.58, -0.1 + Math.sin(a) * 0.58);
        g.strokeStyle = rgba(acc, 0.9); g.lineWidth = 0.05; g.lineCap = 'round'; g.stroke();
      }
      break;
    }
    case 'wave': {
      // Fase lenta (1,5 onda/ciclo) + ondulação rápida: a fase avança
      // 1,5× o ciclo lento para que nenhum intervalo redondo de
      // observação (6 s/10 s) caia perto da fase inicial — com 1×, em
      // 6 s a ondulação rápida cancelava a fase lenta e a onda voltava
      // quase idêntica; e com 2×, em 2,5 s ela voltava idêntica.
      const phase = TAU * t * 1.5 + 0.5 * Math.sin(TAU * u);
      const amp = 0.25 + 0.06 * tri(u);
      g.beginPath();
      for (let x = -0.7; x <= 0.7; x += 0.05) {
        const y = amp * Math.sin(x * 4 + phase) - 0.1;
        if (x === -0.7) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.strokeStyle = rgba(acc, 0.95); g.lineWidth = 0.09; g.lineCap = 'round'; g.stroke();
      g.beginPath();
      for (let x = -0.7; x <= 0.7; x += 0.05) {
        const y = amp * Math.sin(x * 4 + phase + 1.2) + 0.3;
        if (x === -0.7) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.strokeStyle = rgba(g1, 0.8); g.lineWidth = 0.07; g.lineCap = 'round'; g.stroke();
      break;
    }
    case 'eye': {
      const look = 0.05 * Math.sin(TAU * u); // pupila vagueia rápido
      g.beginPath(); g.ellipse(0, 0, 0.55, 0.3 * (0.85 + 0.15 * tri(u)), 0, 0, TAU);
      g.fillStyle = rgba('#FFFFFF', 0.95); g.fill();
      circle(look, 0, 0.14 + 0.06 * tri(u), rgba(acc, 1)); // pupila pulsa
      circle(look + 0.03 * Math.sin(TAU * t), 0, 0.08, rgba('#000000', 0.9));
      circle(-0.06 + look, -0.06, 0.04, rgba('#FFFFFF', 0.95));
      break;
    }
    case 'crown': {
      const bob = -0.12 * tri(u); // joia flutua rápido + balanço lento
      g.save();
      g.translate(0, bob);
      g.rotate(0.08 * Math.sin(TAU * t));
      g.beginPath();
      g.moveTo(-0.5, 0.35); g.lineTo(-0.5, -0.15); g.lineTo(-0.25, 0.05); g.lineTo(0, -0.45);
      g.lineTo(0.25, 0.05); g.lineTo(0.5, -0.15); g.lineTo(0.5, 0.35); g.closePath();
      const gr = g.createLinearGradient(0, -0.45, 0, 0.35);
      gr.addColorStop(0, g1); gr.addColorStop(1, g0);
      g.fillStyle = gr; g.fill();
      circle(0, -0.55, 0.07 * pulse, rgba(acc, 1));
      circle(-0.5, -0.25, 0.05, rgba(acc, 1));
      circle(0.5, -0.25, 0.05, rgba(acc, 1));
      g.restore();
      break;
    }
    case 'stripes': {
      const tilt = 0.25 + 0.3 * tri(u); // listras balançam rápido
      const slide = 0.05 * Math.sin(TAU * t); // + deslizam devagar
      for (let i = -2; i <= 2; i++) {
        g.save(); g.translate(i * 0.28 + slide, 0); g.rotate(tilt);
        g.fillStyle = rgba(i % 2 === 0 ? g0 : g1, 0.9);
        g.fillRect(-0.07, -0.6, 0.14, 1.2);
        g.restore();
      }
      break;
    }
    case 'snow': {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + TAU * t; // floco gira: volta/ciclo lento
        const tw = 0.7 + 0.5 * tri(u + i / 6);
        g.beginPath();
        g.moveTo(0, 0); g.lineTo(Math.cos(a) * 0.55, Math.sin(a) * 0.55);
        g.strokeStyle = rgba('#FFFFFF', 0.95); g.lineWidth = 0.05; g.lineCap = 'round'; g.stroke();
        star(Math.cos(a) * 0.55, Math.sin(a) * 0.55, 0.1 * tw, 0.04, 4, a, rgba(acc, 0.9));
      }
      circle(0, 0, 0.12 * pulse, rgba(acc, 1));
      break;
    }
    case 'eyes': {
      const blink = 0.3 + 0.7 * tri(u); // pisca rápido: fecha até quase fechar
      const look = 0.06 * Math.sin(TAU * u);
      g.beginPath(); g.ellipse(-0.25, -0.1, 0.22, 0.13 * blink, -0.25, 0, TAU); g.fillStyle = rgba(acc, 1); g.fill();
      g.beginPath(); g.ellipse(0.25, -0.1, 0.22, 0.13 * blink, 0.25, 0, TAU); g.fillStyle = rgba(acc, 1); g.fill();
      circle(-0.25 + look, -0.1, 0.05, rgba('#000000', 0.95));
      circle(0.25 + look, -0.1, 0.05, rgba('#000000', 0.95));
      break;
    }
    case 'crack': {
      const glow = 0.6 + 0.4 * tri(u); // rachadura incandescente pulsa rápido
      circle(0, 0, 0.5 * (0.94 + 0.06 * tri(u)), rgba(g0, 0.95));
      g.beginPath();
      g.moveTo(-0.3, -0.4); g.lineTo(-0.1, -0.1); g.lineTo(-0.25, 0.15); g.lineTo(0.05, 0.35);
      g.moveTo(0.25, -0.35); g.lineTo(0.1, 0); g.lineTo(0.3, 0.2);
      g.strokeStyle = rgba(acc, glow); g.lineWidth = 0.05 + 0.03 * tri(u); g.lineCap = 'round'; g.stroke();
      // Brasas subindo (antes só o brilho mudava de opacidade: ~0 px).
      for (let i = 0; i < 3; i++) {
        const rise = ((t * 0.7) + i / 3) % 1;
        circle(0.25 * Math.sin(TAU * t + i * 2.1), -0.35 + 0.7 * rise, 0.045, rgba(acc, 0.9));
      }
      break;
    }
    case 'stars': {
      const rot = -Math.PI / 2 + TAU * t; // constelação gira: volta/ciclo
      const tw = 0.8 + 0.4 * tri(u);
      star(0, -0.1, 0.45 * tw, 0.2, 5, rot, rgba(g1, 0.95));
      star(0, -0.1, 0.28 * tw, 0.12, 5, rot, rgba(acc, 0.9));
      star(0.45, 0.35, 0.1 * tw, 0.04, 4, 0.3 + t, rgba('#FFFFFF', 0.9));
      star(-0.45, -0.4, 0.08 * tw, 0.03, 4, 0.1 + t, rgba('#FFFFFF', 0.9));
      break;
    }
    case 'mane': {
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU + TAU * t * 0.5; // juba gira devagar
        const r = 0.42 + 0.1 * Math.sin(a * 3 + TAU * u); // + pulsa rápido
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
      const open = 0.65 + 0.35 * tri(u); // pétalas desabrocham rápido (app: 3.2 s reverse)
      for (let i = 0; i < 6; i++) petal(0, 0, 0.2 * open, 0.42 * open, (i / 6) * TAU, rgba(i % 2 === 0 ? g0 : g1, 0.9));
      circle(0, 0, 0.16, rgba(acc, 1));
      circle(0, 0, 0.08, rgba('#FFFFFF', 0.9));
      // Poeira orbitando a flor.
      for (let i = 0; i < 3; i++) {
        circle(Math.cos(TAU * t + i * 2.1) * 0.55, Math.sin(TAU * t + i * 2.1) * 0.55, 0.05, rgba('#FFFFFF', 0.8));
      }
      break;
    }
    case 'butterfly': {
      const flap = 0.2 + 0.8 * tri(u); // asas batem rápido, quase fecham (app: 1.4 s reverse)
      g.save();
      g.translate(0, -0.03 * tri(u));
      petal(-0.28, -0.2, 0.3 * flap, 0.2, -0.6, rgba(g0, 0.9));
      petal(0.28, -0.2, 0.3 * flap, 0.2, 0.6, rgba(g0, 0.9));
      petal(-0.24, 0.22, 0.22 * flap, 0.16, 0.5, rgba(g1, 0.9));
      petal(0.24, 0.22, 0.22 * flap, 0.16, -0.5, rgba(g1, 0.9));
      g.beginPath(); g.ellipse(0, 0, 0.07, 0.42, 0, 0, TAU); g.fillStyle = rgba(acc, 1); g.fill();
      g.restore();
      break;
    }
    case 'petals': {
      const drift = 0.2 + 0.2 * tri(u); // pétalas derivam em espiral (app: 6 s)
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU + TAU * t * 0.5;
        petal(Math.cos(a) * drift, Math.sin(a) * drift, 0.16, 0.1, a, rgba(g1, 0.85));
      }
      circle(0, 0, 0.14 * pulse, rgba(acc, 1));
      break;
    }
    case 'heart': {
      const beat = 0.78 + 0.22 * tri(u); // batimento rápido (app: pulso 1.1 s reverse)
      ring(0.62 * beat, acc, 0.04, 0.5); // halo que acompanha o batimento
      g.save();
      g.scale(beat, beat);
      g.beginPath();
      g.moveTo(0, 0.35);
      g.bezierCurveTo(-0.6, -0.1, -0.45, -0.55, 0, -0.25);
      g.bezierCurveTo(0.45, -0.55, 0.6, -0.1, 0, 0.35);
      g.closePath();
      const gr = g.createLinearGradient(0, -0.55, 0, 0.35);
      gr.addColorStop(0, g0); gr.addColorStop(1, g1);
      g.fillStyle = gr; g.fill();
      g.restore();
      break;
    }
    case 'feather': {
      const sway = 0.2 * Math.sin(TAU * u); // pena balança rápido (app: flutuação 4 s reverse)
      g.save();
      g.translate(0.05 * Math.cos(TAU * t), 0);
      g.rotate(sway);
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
      g.restore();
      break;
    }
    case 'bloom': {
      const bloom = 0.45 + 0.55 * tri(u); // flores desabrocham rápido (app: 4 s)
      for (let i = 0; i < 8; i++) petal(0, 0, 0.14 * bloom, 0.34 * bloom, (i / 8) * TAU + TAU * t * 0.25, rgba(i % 2 === 0 ? g0 : g1, 0.85));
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

/** Pinta um avatar Premium num canvas (disco escuro + anel + motivo),
 *  no mesmo padrão de renderPetCanvas (pets-art.js). O disco é o `bg`
 *  escuro do app (quase preto, tingido por avatar) e o gradiente claro
 *  colore SÓ o motivo — antes o disco inteiro era o gradiente claro,
 *  invertendo as cores em relação ao app. */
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
  // Fundo circular escuro (bg do app) + anel de destaque.
  const bg = Array.isArray(def.bg) && def.bg.length === 2 ? def.bg : ['#111111', '#000000'];
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, bg[0]);
  grad.addColorStop(1, bg[1]);
  g.beginPath(); g.arc(size / 2, size / 2, size / 2, 0, TAU); g.fillStyle = grad; g.fill();
  g.beginPath(); g.arc(size / 2, size / 2, size / 2 - 1, 0, TAU);
  g.strokeStyle = rgba(def.accent, 0.9); g.lineWidth = 2; g.stroke();
  // Motivo no espaço [-1, 1]: `time` é o ciclo lento, `fast` o rápido.
  g.save();
  g.translate(size / 2, size / 2);
  g.scale(size / 2.4, size / 2.4);
  drawPremiumAvatarMotif(g, def, opts?.time ?? 0, opts?.fast ?? opts?.time ?? 0);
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

// ── Animação (um único rAF global, molde de startPetAnim/stopPetAnim) ──────
// Como a galeria do app anima os 22 simultaneamente, o portal usa UM loop
// para todos os canvas[data-premium-avatar] do documento. São DOIS ciclos,
// como os dois AnimationControllers de cada avatar no app: um LENTO de
// ~5,3 s (rotação, órbita, deriva) e um RÁPIDO de ~1,6 s (pulso, batida,
// tremular). O ciclo rápido existe por dois motivos medidos: (1) com um
// só ciclo lento, quase todo motivo se mexia < 2 px em 0,5 s —
// imperceptível; (2) o ciclo único sofria aliasing — quadros com 10 s de
// diferença eram idênticos (10 s = 2 ciclos exatos), que foi o 0,23% de
// pixels medido ao vivo. Os períodos 5,3 s e 1,6 s não dividem 6 s nem
// 10 s, então nenhum intervalo redondo de observação cai no mesmo quadro.
// Quadro inicial 0.12, igual aos pets. Cada chamada re-coleta os canvas
// (as telas re-montam o DOM) e só redesenha os visíveis (Intersection-
// Observer; sem ele, todos). Com movimento reduzido, desenha um quadro
// estático e não liga o loop; com a aba oculta, pausa o desenho mas
// mantém o loop para retomar sozinho.
export const PAV_ANIM_MS = 5300;
export const PAV_FAST_MS = 1600;
let pavAnimRaf = 0;
let pavAnimRoots = new Set();
let pavObserver = null;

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

function pavDraw(targets, t, u = t) {
  for (const { cv, def, size } of targets) {
    // Canvas removido do DOM ou fora da tela: pula (o IO atualiza a flag).
    if (typeof cv.isConnected === 'boolean' && !cv.isConnected) continue;
    if (cv.__pavVisible === false) continue;
    try { renderPremiumAvatarCanvas(cv, def, { size, time: t, fast: u }); } catch { /* mantém o quadro anterior */ }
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
  pavDraw(targets, 0.12, 0.12); // quadro inicial do app
  if (pavReducedMotion()) return;
  if (typeof requestAnimationFrame !== 'function') return;
  const loop = (now) => {
    pavAnimRaf = 0;
    if (!pavDocHidden()) {
      pavDraw(
        pavCollect(),
        ((now || 0) % PAV_ANIM_MS) / PAV_ANIM_MS,
        ((now || 0) % PAV_FAST_MS) / PAV_FAST_MS,
      );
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
      + `${seal}${lock}${premiumAvatarCanvasHtml(def, 96)}`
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
