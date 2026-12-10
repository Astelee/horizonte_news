// Check-in diário do portal — espelha CheckinScreen, CheckinCalendar,
// CheckinRewardsConfig e CheckinService do app (lib/screens/checkin_screen.dart,
// lib/widgets/checkin_calendar.dart, lib/config/checkin_rewards_config.dart,
// lib/services/checkin_service.dart) e a lógica já portada para JS em
// cloudflare/horizonte-worker/src/xp.js (computeCheckinStreaks,
// checkinMilestoneForStreak).
//
// Dados em users_xp/{uid} (checkinStreak, longestCheckinStreak,
// checkinFirstDate, lastCheckinDate, equippedCheckinRewardId) +
// subcoleção users_xp/{uid}/checkins/{yyyy-MM-dd} {status, xpAwarded}.
//
// Regras preservadas do app:
//  • sequência mensal — NUNCA atravessa a virada de mês; 'done' e
//    'recovered' contam igual;
//  • o último marco (Sol do Horizonte) é o último dia REAL do mês
//    (28/29/30/31), nunca um 31 fixo;
//  • recuperação: só dia passado do MÊS ATUAL, +10 XP, sem bônus;
//    Premium recupera na hora pelo Worker; não-Premium NÃO chama o
//    endpoint — na web não existe anúncio recompensado, então a
//    recuperação é feita no app (anúncio) ou assinando Premium.
//  • equippedCheckinRewardId não está em xpProtectedKeys(): o dono
//    grava com set+merge (igual a equippedPetId), com checagem
//    client-side de desbloqueio igual à do app.
//
// Módulo ES puro na importação (sem DOM global): o DOM só aparece em
// mountCheckinPage / drawCheckinRewardArt.
import { esc } from './render.js';
import { CONFIG } from './config.js';
import * as F from './firebase.js';
import { doCheckin, postWorker, todayLocalDate } from './xp.js';
import { isPremiumActive } from './name-style.js';

// ── Catálogo (cópia exata de CheckinRewardsConfig.all) ────────────────────
// id = nome do enum CheckinRewardId; storageKey = id de armazenamento
// (users_xp.equippedCheckinRewardId). requiredStreak do Sol do Horizonte
// é o valor "de catálogo" (31); o valor REAL vem de milestonesForMonth().
export const CHECKIN_REWARDS = [
  {
    id: 'faisca', motif: 'faisca', storageKey: 'checkin_faisca', requiredStreak: 3,
    name: 'Faísca', description: 'Uma chama pequena com fagulhas. O começo do hábito.',
    kind: 'emblema', rarity: 1,
    gradient: ['#FF8C3A', '#FFD54F'], accentColor: '#FF8C3A', bonusXp: 15,
  },
  {
    id: 'brasaViva', motif: 'brasaViva', storageKey: 'checkin_brasa_viva', requiredStreak: 5,
    name: 'Brasa Viva', description: 'Núcleo incandescente que pulsa como um coração.',
    kind: 'simbolo', rarity: 2,
    gradient: ['#FF6B00', '#CC2200'], accentColor: '#FF6B00', bonusXp: 25,
  },
  {
    id: 'anelDeFogo', motif: 'anelDeFogo', storageKey: 'checkin_anel_de_fogo', requiredStreak: 7,
    name: 'Anel de Fogo', description: 'Moldura giratória com partículas em brasa ao redor.',
    kind: 'moldura', rarity: 3,
    gradient: ['#FF6D00', '#FFAB40'], accentColor: '#FF9100', bonusXp: 40,
  },
  {
    id: 'chamaDupla', motif: 'chamaDupla', storageKey: 'checkin_chama_dupla', requiredStreak: 10,
    name: 'Chama Dupla', description: 'Duas chamas em órbita, uma clara e uma escura.',
    kind: 'efeito', rarity: 3,
    gradient: ['#FF3D00', '#FFFFFF'], accentColor: '#FF5722', bonusXp: 60,
  },
  {
    id: 'coroaIgnea', motif: 'coroaIgnea', storageKey: 'checkin_coroa_ignea', requiredStreak: 14,
    name: 'Coroa Ígnea', description: 'A coroa de duas semanas seguidas. Só quem não desiste a usa.',
    kind: 'icone', rarity: 4,
    gradient: ['#FFD54F', '#FF6B00'], accentColor: '#FFC107', bonusXp: 90,
  },
  {
    id: 'eclipse', motif: 'eclipse', storageKey: 'checkin_eclipse', requiredStreak: 18,
    name: 'Eclipse', description: 'Um disco escuro coroado por uma corona laranja.',
    kind: 'moldura', rarity: 4,
    gradient: ['#1A0A00', '#FF6B00'], accentColor: '#FF7A1A', bonusXp: 130,
  },
  {
    id: 'fenixDeCinzas', motif: 'fenixDeCinzas', storageKey: 'checkin_fenix_de_cinzas', requiredStreak: 24,
    name: 'Fênix de Cinzas', description: 'Asas em brasa que se recompõem a cada ciclo.',
    kind: 'icone', rarity: 5,
    gradient: ['#FF3D00', '#FFC400'], accentColor: '#FF5722', bonusXp: 200,
  },
  {
    id: 'solDoHorizonte', motif: 'solDoHorizonte', storageKey: 'checkin_sol_do_horizonte', requiredStreak: 31,
    name: 'Sol do Horizonte', description: 'O mês inteiro, sem falhar um dia. O item mais raro do Horizonte News.',
    kind: 'icone', rarity: 5,
    gradient: ['#FFFFFF', '#FFB300', '#FF6B00'], accentColor: '#FFD54F', bonusXp: 350,
  },
];

export const MONTH_COMPLETE_ACHIEVEMENT = 'checkin_month_complete';

export const KIND_LABELS = { emblema: 'EMBLEMA', simbolo: 'SÍMBOLO', moldura: 'MOLDURA', efeito: 'EFEITO', icone: 'ÍCONE' };
export const RARITY_LABELS = { 1: 'Comum', 2: 'Raro', 3: 'Épico', 4: 'Mítico', 5: 'Lendário' };
export const kindLabel = (def) => KIND_LABELS[def?.kind] || '';
export const rarityLabel = (def) => RARITY_LABELS[def?.rarity] || '';

const MONTHS_PT = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const monthLabel = (year, month) => `${MONTHS_PT[month - 1]} de ${year}`.toUpperCase();

// ── Datas (yyyy-MM-dd, mês 1-12) ───────────────────────────────────────────
export const pad2 = (n) => String(n).padStart(2, '0');
export function dateKeyOf(year, month, day) { return `${year}-${pad2(month)}-${pad2(day)}`; }

/** 'yyyy-MM-dd' -> {y, m, d} ou null (formato inválido / data inexistente). */
export function parseDateKey(key) {
  if (typeof key !== 'string') return null;
  const p = key.split('-');
  if (p.length !== 3) return null;
  const y = Number(p[0]); const m = Number(p[1]); const d = Number(p[2]);
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return null;
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() + 1 !== m || dt.getUTCDate() !== d) return null;
  return { y, m, d, ms: dt.getTime() };
}

const cmpParts = (a, b) => (a.y - b.y) || (a.m - b.m) || (a.d - b.d);

/** Quantos dias tem o mês (calendário real: 28/29/30/31). */
export function daysInMonth(year, month) {
  return new Date(year, month, 0).getDate(); // mês 1-12; dia 0 = último do mês anterior
}

/** Lista de recompensas ajustada ao mês: só o ÚLTIMO marco é recalculado
 *  para ser exatamente o último dia real do mês (igual a allForMonth do app). */
export function milestonesForMonth(year, month) {
  const total = daysInMonth(year, month);
  return CHECKIN_REWARDS.map((def, i) => {
    const isLast = i === CHECKIN_REWARDS.length - 1;
    if (!isLast || def.requiredStreak <= total) return { ...def };
    return { ...def, requiredStreak: total };
  });
}

export const defForStorageKey = (key, year, month) => {
  const list = (year && month) ? milestonesForMonth(year, month) : CHECKIN_REWARDS;
  return list.find((d) => d.storageKey === key) || null;
};
export const defById = (id) => CHECKIN_REWARDS.find((d) => d.id === id) || null;

/** Conquista permanente de mês completo (CheckinRewardsConfig.hasCompletedMonth). */
export function hasCompletedMonthData(xp) {
  if (!xp || typeof xp !== 'object') return false;
  if (Array.isArray(xp.achievements) && xp.achievements.includes(MONTH_COMPLETE_ACHIEVEMENT)) return true;
  if (xp.equippedCheckinRewardId === 'checkin_sol_do_horizonte') return true;
  return (Number(xp.longestCheckinStreak) || 0) >= 31;
}

/** Desbloqueio permanente (CheckinRewardsConfig.isUnlocked): o Sol do
 *  Horizonte depende do mês completo (ou recorde >= 31, compatibilidade
 *  com perfis antigos); os demais, do recorde. */
export function isUnlocked(def, longestStreak, completedMonth = false) {
  if (!def) return false;
  if (def.id === 'solDoHorizonte') return !!completedMonth || longestStreak >= 31;
  return longestStreak >= def.requiredStreak;
}

export function unlockedFor(longestStreak, completedMonth = false, year, month) {
  return milestonesForMonth(year, month).filter((r) => isUnlocked(r, longestStreak, completedMonth));
}

/** Primeira recompensa ainda bloqueada no mês, ou null (coleção completa). */
export function nextLocked(longestStreak, completedMonth = false, year, month) {
  const now = new Date();
  const y = year ?? now.getFullYear();
  const m = month ?? now.getMonth() + 1;
  for (const r of milestonesForMonth(y, m)) {
    if (!isUnlocked(r, longestStreak, completedMonth)) return r;
  }
  return null;
}

/** Fração 0..1 do caminho entre o marco anterior e o próximo
 *  (CheckinRewardsConfig.progressToNext). */
export function progressToNext(currentStreak, longestStreak, completedMonth = false, year, month) {
  const now = new Date();
  const y = year ?? now.getFullYear();
  const m = month ?? now.getMonth() + 1;
  const list = milestonesForMonth(y, m);
  const next = nextLocked(longestStreak, completedMonth, y, m);
  if (!next) return 1;
  let prev = 0;
  for (const r of list) {
    if (r.requiredStreak < next.requiredStreak) prev = r.requiredStreak;
  }
  const span = next.requiredStreak - prev;
  if (span <= 0) return 0;
  return Math.min(span, Math.max(0, currentStreak - prev)) / span;
}

// ── Regra de dia recuperável ────────────────────────────────────────────────
/** REGRA ÚNICA do app (CheckinService.isRecoverableDay): dia PASSADO
 *  (nunca hoje nem o futuro) que pertence ao MÊS ATUAL. */
export function isRecoverableDay(dayISO, todayISO) {
  const d = parseDateKey(dayISO);
  const t = parseDateKey(todayISO);
  if (!d || !t) return false;
  return cmpParts(d, t) < 0 && d.y === t.y && d.m === t.m;
}

/** Classifica um dia do calendário (CheckinService.classifyDay).
 *  statuses: mapa 'yyyy-MM-dd' -> 'done' | 'recovered'.
 *  firstDateISO: checkinFirstDate — dias antes dele são 'beforeStart'
 *  (sem registro e fora da janela de recuperação). Sem ele, dias de
 *  meses anteriores ao mês atual também são 'beforeStart'. */
export function classifyDay(dayISO, statuses, todayISO, firstDateISO = null) {
  const day = parseDateKey(dayISO);
  const today = parseDateKey(todayISO);
  if (!day || !today) return 'beforeStart';
  const st = statuses?.[dayISO];
  if (st === 'done') return 'done';
  if (st === 'recovered') return 'recovered';
  if (cmpParts(day, today) > 0) return 'future';
  if (firstDateISO) {
    const first = parseDateKey(firstDateISO);
    if (first && cmpParts(day, first) < 0) return 'beforeStart';
  } else if (day.y !== today.y || day.m !== today.m) {
    return 'beforeStart';
  }
  if (cmpParts(day, today) === 0) return 'today';
  return 'missed';
}

// ── Sequência (porte de computeCheckinStreaks do Worker / do app) ──────────
/** Sequência atual, recorde, primeiro/último dia — base MENSAL, nunca
 *  atravessa a virada de mês; 'done' e 'recovered' contam igual. */
export function computeStreaks(statuses, todayISO) {
  const today = parseDateKey(todayISO);
  const dates = [];
  let recoveredDays = 0;
  for (const [key, status] of Object.entries(statuses || {})) {
    const parsed = parseDateKey(key);
    if (!parsed) continue;
    dates.push(parsed);
    if (status === 'recovered') recoveredDays++;
  }
  if (dates.length === 0 || !today) {
    return { current: 0, longest: 0, lastDate: null, firstDate: null, totalDays: 0, recoveredDays: 0 };
  }
  dates.sort(cmpParts);
  const nextDay = ({ y, m, d }) => {
    const dt = new Date(Date.UTC(y, m - 1, d + 1));
    return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
  };
  const isSameMonthNextDay = (prev, cur) => {
    const n = nextDay(prev);
    return n.y === cur.y && n.m === cur.m && n.d === cur.d && prev.y === cur.y && prev.m === cur.m;
  };
  const sameDay = (a, b) => a.y === b.y && a.m === b.m && a.d === b.d;

  let longest = 1;
  let run = 1;
  for (let i = 1; i < dates.length; i++) {
    run = isSameMonthNextDay(dates[i - 1], dates[i]) ? run + 1 : 1;
    if (run > longest) longest = run;
  }

  const last = dates[dates.length - 1];
  const yday = new Date(Date.UTC(today.y, today.m - 1, today.d - 1));
  const yesterday = { y: yday.getUTCFullYear(), m: yday.getUTCMonth() + 1, d: yday.getUTCDate() };
  const lastIsValidAnchor = sameDay(last, today)
    || (sameDay(last, yesterday) && last.y === today.y && last.m === today.m);
  let current = 0;
  if (lastIsValidAnchor) {
    current = 1;
    for (let i = dates.length - 1; i > 0; i--) {
      if (isSameMonthNextDay(dates[i - 1], dates[i])) current++;
      else break;
    }
  }
  const fmt = (p) => dateKeyOf(p.y, p.m, p.d);
  return {
    current, longest,
    lastDate: fmt(last), firstDate: fmt(dates[0]),
    totalDays: dates.length, recoveredDays,
  };
}

/** Semanas do calendário do mês (domingo = coluna 0): cada semana é um
 *  array de 7 posições com o número do dia ou null (casa vazia). */
export function monthMatrix(year, month) {
  const total = daysInMonth(year, month);
  const leading = new Date(year, month - 1, 1).getDay(); // domingo = 0
  const weeks = [];
  let week = new Array(7).fill(null);
  let col = leading;
  for (let d = 1; d <= total; d++) {
    week[col] = d;
    col++;
    if (col === 7) { weeks.push(week); week = new Array(7).fill(null); col = 0; }
  }
  if (col !== 0) weeks.push(week);
  return weeks;
}

/** Mês completo: todos os dias do mês com 'done' ou 'recovered'. */
export function hasCompletedMonth(statuses, year, month) {
  const total = daysInMonth(year, month);
  for (let d = 1; d <= total; d++) {
    const st = statuses?.[dateKeyOf(year, month, d)];
    if (st !== 'done' && st !== 'recovered') return false;
  }
  return true;
}

/** Quantos dias perdidos (ainda recuperáveis) existem no mês atual:
 *  dias passados do mês sem registro. */
export function countRecoverableDays(statuses, todayISO, firstDateISO = null) {
  const today = parseDateKey(todayISO);
  if (!today) return 0;
  let n = 0;
  for (let d = 1; d < today.d; d++) {
    const key = dateKeyOf(today.y, today.m, d);
    if (statuses?.[key]) continue;
    if (classifyDay(key, statuses, todayISO, firstDateISO) === 'missed') n++;
  }
  return n;
}

// ── Arte (desenho simplificado em canvas, no espírito de pets-art.js e
// premium-avatars.js) ─────────────────────────────────────────────────────
// Cada uma das 8 recompensas tem um motivo PRÓPRIO em canvas, recriado de
// forma simplificada a partir dos CustomPainters do app
// (lib/widgets/checkin_reward_painters.dart): mesmas cores/gradientes de
// CheckinRewardsConfig e um motivo reconhecível por emblema — não uma
// cópia pixel a pixel. Antes, as 8 usavam o mesmo orbe + chama genérico
// (uma bolinha laranja igual para todas), que foi o que o Diego reportou.
//
// Animação igual à do app: um ciclo LENTO de 6 s (o Ticker do app vale
// 1.0 a cada 6 s) para rotação/órbita/bater de asa, e um ciclo RÁPIDO de
// 1,6 s (molde de premium-avatars.js) para pulso/tremular/brasas — os
// dois períodos não dividem 6 s nem 10 s, então nenhum intervalo redondo
// de observação cai no mesmo quadro (o aliasing que a PR #28 mediu ao
// vivo nos avatares). Com movimento reduzido, um quadro estático.
// Bloqueada: quadro congelado e apagado (o CSS ainda aplica grayscale +
// opacidade no tile).
const TAU = Math.PI * 2;
export const CHK_ANIM_MS = 6000; // ciclo lento do app (6 s por "volta")
export const CHK_FAST_MS = 1600; // ciclo rápido (pulso/tremular/brasas)

function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return [255, 255, 255];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const rgba = (hex, a) => { const [r, g, b] = hexToRgb(hex); return `rgba(${r},${g},${b},${a})`; };

/** Onda triangular 0→1→0 no ciclo (t em [0,1)). */
const tri = (t) => {
  const u = ((t % 1) + 1) % 1;
  return 1 - Math.abs(1 - 2 * u);
};

/** Pseudo-aleatório determinístico 0..1 (partículas estáveis entre quadros). */
const rnd = (seed) => {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return x - Math.floor(x);
};

/** Gradiente linear com paradas [[offset, cor], ...]. */
function vGrad(g, x0, y0, x1, y1, stops) {
  const gr = g.createLinearGradient(x0, y0, x1, y1);
  for (const [o, c] of stops) gr.addColorStop(o, c);
  return gr;
}

/** Halo suave (glow) centrado na origem, raio r (espaço normalizado). */
function glow(g, r, color, a) {
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, r);
  gr.addColorStop(0, rgba(color, a));
  gr.addColorStop(1, rgba(color, 0));
  g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fillStyle = gr; g.fill();
}

/** Chama estilizada (gota com ponta), como _flamePath do app: base em
 *  baseY, altura h, largura w; flick desloca a ponta (tremular). */
function drawFlame(g, cx, baseY, w, h, flick, fill) {
  const tipX = cx + flick * w * 0.18;
  g.beginPath();
  g.moveTo(cx, baseY);
  g.bezierCurveTo(cx - w * 0.62, baseY - h * 0.10, cx - w * 0.52, baseY - h * 0.62, tipX, baseY - h);
  g.bezierCurveTo(cx + w * 0.52, baseY - h * 0.62, cx + w * 0.62, baseY - h * 0.10, cx, baseY);
  g.closePath();
  g.fillStyle = fill;
  g.fill();
}

/** Brasas subindo ao redor da origem (espaço normalizado, raio ~1).
 *  A fase usa o ciclo RÁPIDO `u`: as brasas sobem e somem a cada 1,6 s,
 *  então todo motivo tem movimento rápido visível — e quadros com 6 s
 *  de diferença nunca são idênticos (6 s = 3,75 ciclos rápidos). */
function embers(g, u, count, color, maxSize = 0.03) {
  for (let i = 0; i < count; i++) {
    const phase = (u + rnd(i * 3 + 1)) % 1;
    const ang = rnd(i * 7 + 2) * TAU;
    const dist = 0.35 + 0.75 * rnd(i * 5 + 3);
    const x = Math.cos(ang) * dist * (0.6 + 0.4 * phase);
    const y = Math.sin(ang) * dist * 0.4 - phase * 0.9;
    const fade = Math.sin(phase * Math.PI);
    g.beginPath();
    g.arc(x, y, maxSize * (0.4 + 0.6 * fade), 0, TAU);
    g.fillStyle = rgba(color, 0.85 * fade);
    g.fill();
  }
}

/** Desenha o motivo da recompensa no espaço normalizado [-1, 1]
 *  (origem no centro). `t` é o ciclo LENTO 0..1 (6 s: rotação, órbita,
 *  bater de asa) e `u` o ciclo RÁPIDO 0..1 (1,6 s: pulso, tremular,
 *  brasas) — espelho dos painters do app, que usam o tempo acumulado
 *  de 6 s com multiplicadores diferentes por camada. */
export function drawCheckinRewardMotif(g, def, t = 0, u = t) {
  const grad = Array.isArray(def?.gradient) && def.gradient.length ? def.gradient : ['#FF8C3A', '#FFD54F'];
  const accent = def?.accentColor || grad[0];
  const motif = def?.motif || def?.id || 'faisca';

  switch (motif) {
    // 1) FAÍSCA — chama pequena com fagulhas (app: _FaiscaPainter).
    case 'faisca': {
      const flick = Math.sin(TAU * u * 2); // tremular rápido (app: sin(t*π*6))
      glow(g, 0.68, accent, 0.30 + 0.10 * Math.abs(flick));
      drawFlame(g, 0, 0.52, 0.46, 0.62, flick,
        vGrad(g, 0, 0.52, 0, -0.10, [[0, '#CC2200'], [0.5, accent], [1, '#FFD54F']]));
      drawFlame(g, 0, 0.52, 0.24, 0.34, -flick * 0.8,
        vGrad(g, 0, 0.52, 0, 0.18, [[0, '#FFB300'], [1, '#FFFFFF']]));
      embers(g, u, 8, '#FFCC80', 0.03);
      break;
    }
    // 2) BRASA VIVA — núcleo incandescente pulsante (app: _BrasaVivaPainter).
    case 'brasaViva': {
      // Pulso tipo batimento no ciclo rápido (app: 2 picos por ciclo de 6 s).
      const beat = Math.pow(Math.abs(Math.sin(TAU * u)), 3);
      const r = 0.20 + 0.07 * beat;
      glow(g, 0.84, accent, 0.28 + 0.22 * beat);
      // Anéis de calor que se expandem e somem (ciclo lento).
      for (let i = 0; i < 3; i++) {
        const p = (t * 2 + i / 3) % 1;
        g.beginPath(); g.arc(0, 0, 0.22 + 0.26 * p, 0, TAU);
        g.strokeStyle = rgba(accent, 0.45 * (1 - p)); g.lineWidth = 0.018; g.stroke();
      }
      // Núcleo: branco → âmbar → laranja → vermelho.
      const core = g.createRadialGradient(0, 0, 0, 0, 0, r * 1.6);
      core.addColorStop(0, '#FFFFFF'); core.addColorStop(0.3, '#FFB300');
      core.addColorStop(0.65, '#FF6B00'); core.addColorStop(1, '#8A1500');
      g.beginPath(); g.arc(0, 0, r * 1.4, 0, TAU); g.fillStyle = core; g.fill();
      // Rachaduras incandescentes na superfície.
      g.strokeStyle = rgba('#FFE0B2', 0.55 + 0.3 * beat);
      g.lineWidth = 0.012; g.lineCap = 'round';
      for (let i = 0; i < 5; i++) {
        const a = rnd(i * 11 + 4) * TAU;
        g.beginPath();
        g.moveTo(Math.cos(a) * r * 0.3, Math.sin(a) * r * 0.3);
        g.lineTo(Math.cos(a + 0.25) * r * 1.2, Math.sin(a + 0.25) * r * 1.2);
        g.stroke();
      }
      embers(g, u, 10, '#FFAB40', 0.028);
      break;
    }
    // 3) ANEL DE FOGO — moldura giratória com partículas (app: _AnelDeFogoPainter).
    case 'anelDeFogo': {
      const R = 0.38;
      glow(g, R * 1.15, accent, 0.24);
      // Anel base escuro (dá profundidade).
      g.beginPath(); g.arc(0, 0, R, 0, TAU);
      g.strokeStyle = '#1A0A00'; g.lineWidth = 0.07; g.stroke();
      // Arco luminoso giratório (lento) com cauda clara.
      const arcGrad = g.createLinearGradient(-R, 0, R, 0);
      arcGrad.addColorStop(0, rgba(accent, 0.15));
      arcGrad.addColorStop(0.8, accent);
      arcGrad.addColorStop(1, '#FFF3E0');
      g.save(); g.rotate(TAU * t);
      g.beginPath(); g.arc(0, 0, R, 0, Math.PI * 1.55);
      g.strokeStyle = arcGrad; g.lineWidth = 0.06; g.lineCap = 'round'; g.stroke();
      g.restore();
      // Segundo arco, contra-rotativo, mais fino.
      g.save(); g.rotate(-TAU * t * 0.7);
      g.beginPath(); g.arc(0, 0, R * 0.86, 0, Math.PI * 0.9);
      g.strokeStyle = rgba('#FFB74D', 0.85); g.lineWidth = 0.025; g.lineCap = 'round'; g.stroke();
      g.restore();
      // Partículas orbitando o anel (lento) + faísca brilhante (rápido).
      for (let i = 0; i < 14; i++) {
        const a = TAU * t + rnd(i * 5 + 1) * TAU;
        const rr = R + (rnd(i * 9 + 2) - 0.5) * 0.14;
        g.beginPath();
        g.arc(Math.cos(a) * rr, Math.sin(a) * rr, 0.008 + 0.014 * rnd(i * 3 + 7), 0, TAU);
        g.fillStyle = rgba('#FFCC80', 0.8); g.fill();
      }
      g.beginPath();
      g.arc(Math.cos(TAU * u) * R * 1.05, Math.sin(TAU * u) * R * 1.05, 0.035, 0, TAU);
      g.fillStyle = rgba('#FFFFFF', 0.95); g.fill();
      break;
    }
    // 4) CHAMA DUPLA — duas chamas em órbita, clara e escura (app: _ChamaDuplaPainter).
    case 'chamaDupla': {
      const orbit = 0.20;
      const a = TAU * t;
      glow(g, 0.72, accent, 0.22);
      // Trilha da órbita.
      g.beginPath(); g.arc(0, 0, orbit, 0, TAU);
      g.strokeStyle = rgba('#FFFFFF', 0.10); g.lineWidth = 0.008; g.stroke();
      const p1 = [Math.cos(a) * orbit, Math.sin(a) * orbit];
      const p2 = [-p1[0], -p1[1]];
      const darkFront = Math.sin(a) > 0;
      const drawDark = () => drawFlame(g, p2[0], p2[1] + 0.10 * 0.95, 0.26 * 0.95, 0.40 * 0.95,
        Math.sin(TAU * u * 2),
        vGrad(g, 0, p2[1] + 0.10, 0, p2[1] - 0.30, [[0, '#3A0A00'], [0.5, '#CC2200'], [1, '#FF3D00']]));
      const drawLight = () => drawFlame(g, p1[0], p1[1] + 0.10, 0.26, 0.40,
        Math.cos(TAU * u * 2),
        vGrad(g, 0, p1[1] + 0.10, 0, p1[1] - 0.30, [[0, '#FF6B00'], [0.5, '#FFD54F'], [1, '#FFFFFF']]));
      // Chama escura (atrás) e clara (na frente) — profundidade.
      if (darkFront) { drawLight(); drawDark(); } else { drawDark(); drawLight(); }
      embers(g, u, 9, '#FFFFFF', 0.02);
      break;
    }
    // 5) COROA ÍGNEA — coroa dourada com gemas e chamas nas pontas (app: _CoroaIgneaPainter).
    case 'coroaIgnea': {
      const pulse = 0.5 + 0.5 * Math.sin(TAU * u);
      glow(g, 0.80, accent, 0.26 + 0.14 * pulse);
      const left = -0.30, right = 0.30, baseY = 0.20, topY = -0.20, midDip = 0.02;
      // Corpo da coroa: 5 pontas.
      const crownPath = () => {
        g.beginPath();
        g.moveTo(left, baseY);
        g.lineTo(left - 0.02, topY);
        g.lineTo(-0.15, midDip);
        g.lineTo(-0.07, topY - 0.05);
        g.lineTo(0, midDip - 0.02);
        g.lineTo(0.07, topY - 0.05);
        g.lineTo(0.15, midDip);
        g.lineTo(right + 0.02, topY);
        g.lineTo(right, baseY);
        g.closePath();
      };
      crownPath();
      const cg = g.createLinearGradient(0, topY, 0, baseY);
      cg.addColorStop(0, '#FFF3B0'); cg.addColorStop(0.5, '#FFC107'); cg.addColorStop(1, '#FF6B00');
      g.fillStyle = cg; g.fill();
      g.strokeStyle = '#FFE082'; g.lineWidth = 0.014; g.lineJoin = 'round'; g.stroke();
      // Faixa da base com "gemas".
      g.fillStyle = '#8A2A00';
      g.fillRect(left, baseY - 0.05, right - left, 0.09);
      for (let i = 0; i < 5; i++) {
        const gx = left + (right - left) * (0.12 + 0.19 * i);
        g.beginPath(); g.arc(gx, baseY - 0.005, 0.017, 0, TAU);
        g.fillStyle = rgba('#FFFFFF', 0.7 + 0.3 * pulse); g.fill();
      }
      // Chamas nas pontas.
      const tips = [[left - 0.02, topY], [-0.07, topY - 0.05], [0.07, topY - 0.05], [right + 0.02, topY]];
      for (let i = 0; i < tips.length; i++) {
        const f = Math.sin(TAU * u * 2 + i);
        drawFlame(g, tips[i][0], tips[i][1] + 0.01, 0.07, 0.12 + 0.03 * pulse, f,
          vGrad(g, 0, tips[i][1] + 0.01, 0, tips[i][1] - 0.12, [[0, '#FF6B00'], [1, '#FFF3E0']]));
      }
      // Varredura de brilho cruzando a coroa (lento), clipada ao corpo.
      const sweepSpan = (right - left) + 0.30;
      const sweepPhase = (t * 1.5) % 1;
      const sweepX = left - 0.15 + sweepSpan * sweepPhase;
      g.save();
      crownPath(); g.clip();
      g.fillStyle = rgba('#FFFFFF', 0.35);
      g.fillRect(sweepX - 0.05, topY - 0.1, 0.10, 0.5);
      g.restore();
      embers(g, u, 10, '#FFE082', 0.026);
      break;
    }
    // 6) ECLIPSE — disco escuro com corona laranja (app: _EclipsePainter).
    case 'eclipse': {
      const r = 0.24;
      const pulse = 0.5 + 0.5 * Math.sin(TAU * u);
      glow(g, 0.84, accent, 0.30 + 0.12 * pulse);
      // Raios da corona (giram devagar, comprimento pulsa rápido).
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * TAU + t * Math.PI * 0.4;
        const len = (0.10 + 0.07 * rnd(i * 4 + 1)) * (0.8 + 0.35 * Math.sin(TAU * u + i * 1.3));
        g.beginPath();
        g.moveTo(Math.cos(a) * r * 1.02, Math.sin(a) * r * 1.02);
        g.lineTo(Math.cos(a) * (r + len), Math.sin(a) * (r + len));
        g.strokeStyle = rgba('#FFB74D', 0.55); g.lineWidth = 0.012; g.lineCap = 'round'; g.stroke();
      }
      // Anel de luz fino (a "linha do eclipse").
      g.beginPath(); g.arc(0, 0, r * 1.06, 0, TAU);
      g.strokeStyle = '#FFE0B2'; g.lineWidth = 0.02; g.stroke();
      // Disco escuro com leve gradiente para dar volume.
      const disc = g.createRadialGradient(-0.07, -0.07, 0, 0, 0, r);
      disc.addColorStop(0, '#1C1208'); disc.addColorStop(1, '#000000');
      g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fillStyle = disc; g.fill();
      // "Anel de diamante": ponto brilhante que percorre a borda (lento).
      const da = TAU * t;
      const dp = [Math.cos(da) * r * 1.06, Math.sin(da) * r * 1.06];
      const dGlow = g.createRadialGradient(dp[0], dp[1], 0, dp[0], dp[1], 0.05);
      dGlow.addColorStop(0, rgba('#FFFFFF', 0.9)); dGlow.addColorStop(1, rgba('#FFFFFF', 0));
      g.beginPath(); g.arc(dp[0], dp[1], 0.05, 0, TAU); g.fillStyle = dGlow; g.fill();
      g.beginPath(); g.arc(dp[0], dp[1], 0.014, 0, TAU); g.fillStyle = '#FFFFFF'; g.fill();
      embers(g, u, 8, '#FF9800', 0.022);
      break;
    }
    // 7) FÊNIX DE CINZAS — asas em brasa que se recompõem (app: _FenixPainter).
    case 'fenixDeCinzas': {
      // Ciclo: bate as asas (lento); no fim "se recompõe" (brilho sobe).
      const flap = Math.sin(TAU * t);
      const rebirth = Math.pow(Math.max(0, Math.sin(TAU * t - 1.2)), 2);
      glow(g, 0.84, accent, 0.26 + 0.20 * rebirth);
      const root = [0, 0.02];
      const wingPath = (rightSide) => {
        const dir = rightSide ? 1 : -1;
        g.beginPath();
        g.moveTo(root[0], root[1]);
        // 5 penas: cada uma mais longa/aberta, com o bater das asas.
        for (let i = 0; i < 5; i++) {
          const k = i / 4;
          const ang = (-0.55 + k * 1.05) + flap * 0.25;
          const len = 0.30 + 0.16 * (1 - Math.abs(k - 0.35));
          const tip = [
            root[0] + dir * Math.cos(ang) * len,
            root[1] - Math.sin(ang) * len * 0.9 + k * 0.10,
          ];
          const ctrl = [
            root[0] + dir * len * 0.45,
            root[1] - 0.22 * (1 - k) - flap * 0.05,
          ];
          g.quadraticCurveTo(ctrl[0], ctrl[1], tip[0], tip[1]);
          g.lineTo(root[0], root[1] + 0.02 * i);
        }
        g.closePath();
      };
      const wg = g.createLinearGradient(0, 0.4, 0, -0.4);
      wg.addColorStop(0, '#3A0A00'); wg.addColorStop(0.35, '#CC2200');
      wg.addColorStop(0.7, '#FF6B00'); wg.addColorStop(1, '#FFC400');
      for (const right of [false, true]) {
        wingPath(right);
        g.fillStyle = wg; g.fill();
        g.strokeStyle = rgba('#FFCC80', 0.7); g.lineWidth = 0.008; g.stroke();
      }
      // Corpo/cabeça: gota luminosa central.
      drawFlame(g, 0, 0.20, 0.15, 0.34, flap * 0.4,
        vGrad(g, 0, 0.20, 0, -0.14, [[0, '#FF6B00'], [0.5, '#FFE082'], [1, '#FFFFFF']]));
      g.beginPath(); g.arc(0, -0.10, 0.022, 0, TAU); g.fillStyle = '#FFFFFF'; g.fill();
      // Cinzas caindo (rápido) + brasas subindo (o ciclo de renascimento).
      for (let i = 0; i < 10; i++) {
        const p = (u + rnd(i * 6 + 1)) % 1;
        const x = (rnd(i * 4 + 2) - 0.5) * 0.7;
        const y = 0.05 + p * 0.35;
        g.beginPath(); g.arc(x, y, 0.012, 0, TAU);
        g.fillStyle = rgba('#FFFFFF', 0.35 * (1 - p)); g.fill();
      }
      embers(g, u, 12, '#FFAB40', 0.026);
      break;
    }
    // 8) SOL DO HORIZONTE — coroa solar lendária (app: _SolPainter).
    case 'solDoHorizonte': {
      const pulse = 0.5 + 0.5 * Math.sin(TAU * u);
      const r = 0.19;
      // Halo em camadas — profundidade máxima do catálogo.
      glow(g, 1.0, '#FF6B00', 0.22 + 0.10 * pulse);
      glow(g, 0.68, '#FFB300', 0.30 + 0.12 * pulse);
      // Raios longos (giram) e curtos (contra-giram), com ondulação rápida.
      const rays = (n, inner, outer, rot, w, col) => {
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU + rot;
          const wob = 0.85 + 0.25 * Math.sin(TAU * u * 2 + i * 1.7);
          g.beginPath();
          g.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
          g.lineTo(Math.cos(a) * (inner + (outer - inner) * wob),
            Math.sin(a) * (inner + (outer - inner) * wob));
          g.strokeStyle = col; g.lineWidth = w; g.lineCap = 'round'; g.stroke();
        }
      };
      rays(16, r * 1.25, 0.47, TAU * t * 0.5, 0.018, rgba('#FFD54F', 0.9));
      rays(16, r * 1.20, 0.36, -TAU * t * 0.7 + 0.2, 0.012, rgba('#FFFFFF', 0.75));
      // Anel dourado externo.
      g.beginPath(); g.arc(0, 0, r * 1.18, 0, TAU);
      g.strokeStyle = '#FFE082'; g.lineWidth = 0.016; g.stroke();
      // Disco solar: branco → âmbar → laranja.
      const disc = g.createRadialGradient(0, 0, 0, 0, 0, r);
      disc.addColorStop(0, '#FFFFFF'); disc.addColorStop(0.35, '#FFE082');
      disc.addColorStop(0.7, '#FFB300'); disc.addColorStop(1, '#FF6B00');
      g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fillStyle = disc; g.fill();
      // Mini-coroa sobre o sol (referência ao marco de 1 ano).
      const cy = -r * 1.55;
      g.beginPath();
      g.moveTo(-0.10, cy + 0.05); g.lineTo(-0.11, cy - 0.01); g.lineTo(-0.05, cy + 0.02);
      g.lineTo(0, cy - 0.05); g.lineTo(0.05, cy + 0.02); g.lineTo(0.11, cy - 0.01);
      g.lineTo(0.10, cy + 0.05); g.closePath();
      const cg = g.createLinearGradient(0, cy - 0.05, 0, cy + 0.05);
      cg.addColorStop(0, '#FFFFFF'); cg.addColorStop(1, '#FFC107');
      g.fillStyle = cg; g.fill();
      embers(g, u, 16, '#FFFFFF', 0.024);
      break;
    }
    default: {
      // Motivo desconhecido: chama genérica (fallback do desenho antigo).
      drawFlame(g, 0, 0.5, 0.4, 0.6, Math.sin(TAU * u),
        vGrad(g, 0, 0.5, 0, -0.1, [[0, accent], [1, '#FFFFFF']]));
      break;
    }
  }
}

export function drawCheckinRewardArt(canvas, def, { locked = false, time = 0, fast = time } = {}) {
  if (!canvas || typeof canvas.getContext !== 'function') return false;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;
  const w = canvas.width || 96;
  const h = canvas.height || 96;
  const cx = w / 2;
  const cy = h / 2;
  const R = Math.min(w, h) / 2;
  ctx.clearRect(0, 0, w, h);
  const safe = (def && typeof def === 'object' && (def.motif || def.id)) ? def : null;
  const grad = Array.isArray(safe?.gradient) && safe.gradient.length ? safe.gradient : ['#FF8C3A', '#FFD54F'];
  const accent = safe?.accentColor || grad[0];
  const dim = locked ? 0.45 : 1;

  // Halo.
  const halo = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
  halo.addColorStop(0, rgba(accent, 0.55 * dim));
  halo.addColorStop(1, rgba(accent, 0));
  ctx.fillStyle = halo;
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();

  // Motivo no espaço normalizado [-1, 1]. Bloqueado: quadro congelado (t=0).
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(R, R);
  ctx.globalAlpha = dim;
  drawCheckinRewardMotif(ctx,
    safe || { id: 'faisca', motif: 'faisca', gradient: grad, accentColor: accent },
    locked ? 0 : time, locked ? 0 : fast);
  ctx.restore();
  return true;
}

/** Pinta todos os canvas[data-checkin-art] de um elemento (mesmo padrão
 *  de paintPremiumAvatarCanvases). Sem canvas, não faz nada. */
export function paintCheckinRewardCanvases(root, { time = 0.12, fast = 0.12 } = {}) {
  if (!root || typeof root.querySelectorAll !== 'function') return;
  for (const cv of root.querySelectorAll('canvas[data-checkin-art]')) {
    try {
      const key = typeof cv.getAttribute === 'function'
        ? cv.getAttribute('data-checkin-art') : cv.dataset?.checkinArt;
      const def = defForStorageKey(key) || CHECKIN_REWARDS.find((d) => d.id === key);
      if (!def) continue;
      const locked = (typeof cv.getAttribute === 'function'
        ? cv.getAttribute('data-checkin-locked') : cv.dataset?.checkinLocked) === '1';
      drawCheckinRewardArt(cv, def, { locked, time, fast });
    } catch { /* arte indisponível: mantém o canvas sem desenho */ }
  }
}

// ── Animação (um único rAF global, molde de startPremiumAvatarAnim) ────────
// Como o cofre do app anima os 8 simultaneamente, o portal usa UM loop
// para todos os canvas[data-checkin-art] do documento. São DOIS ciclos,
// como no app (lento de 6 s + camadas rápidas): um LENTO de 6 s
// (CHK_ANIM_MS — o Ticker do app) para rotação/órbita/bater de asa, e um
// RÁPIDO de 1,6 s (CHK_FAST_MS) para pulso/tremular/brasas. Os períodos
// 6 s e 1,6 s não dividem 6 s nem 10 s em conjunto (6 s = 3,75 ciclos
// rápidos; 10 s = 1,67 lentos e 6,25 rápidos), então nenhum intervalo
// redondo de observação cai no mesmo quadro. Quadro inicial 0.12, igual
// aos pets e aos avatares. Cada chamada re-coleta os canvas (as telas
// re-montam o DOM) e só redesenha os visíveis (IntersectionObserver;
// sem ele, todos). Com movimento reduzido, desenha um quadro estático
// e não liga o loop; com a aba oculta, pausa o desenho mas mantém o
// loop para retomar sozinho. Canvas bloqueado (data-checkin-locked=1)
// não entra no loop: fica no quadro congelado.
let chkAnimRaf = 0;
let chkAnimRoots = new Set();
let chkObserver = null;

function chkReducedMotion() {
  try {
    if (typeof matchMedia === 'function') return matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
  } catch { /* segue animando */ }
  return false;
}

function chkDocHidden() {
  return typeof document !== 'undefined' && document.hidden === true;
}

function chkCollect() {
  const targets = [];
  for (const root of chkAnimRoots) {
    if (!root || typeof root.querySelectorAll !== 'function') continue;
    for (const cv of root.querySelectorAll('canvas[data-checkin-art]')) {
      const key = typeof cv.getAttribute === 'function'
        ? cv.getAttribute('data-checkin-art') : cv.dataset?.checkinArt;
      const def = defForStorageKey(key) || CHECKIN_REWARDS.find((d) => d.id === key);
      if (!def) continue;
      const locked = (typeof cv.getAttribute === 'function'
        ? cv.getAttribute('data-checkin-locked') : cv.dataset?.checkinLocked) === '1';
      if (locked) continue;
      targets.push({ cv, def });
      if (chkObserver && typeof cv.isConnected === 'boolean' && cv.isConnected) chkObserver.observe(cv);
      else if (chkObserver && typeof cv.isConnected !== 'boolean') chkObserver.observe(cv);
    }
  }
  return targets;
}

function chkDraw(targets, t, u = t) {
  for (const { cv, def } of targets) {
    // Canvas removido do DOM ou fora da tela: pula (o IO atualiza a flag).
    if (typeof cv.isConnected === 'boolean' && !cv.isConnected) continue;
    if (cv.__chkVisible === false) continue;
    try { drawCheckinRewardArt(cv, def, { time: t, fast: u }); } catch { /* mantém o quadro anterior */ }
  }
}

export function stopCheckinRewardAnim() {
  if (chkAnimRaf) {
    if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(chkAnimRaf);
    chkAnimRaf = 0;
  }
  if (chkObserver) { chkObserver.disconnect(); chkObserver = null; }
  chkAnimRoots = new Set();
}

/** Liga o loop de animação dos emblemas do check-in (chamar após cada
 *  render; a montagem anterior é parada). Sem canvas, não faz nada. */
export function startCheckinRewardAnim(root) {
  stopCheckinRewardAnim();
  const doc = typeof document !== 'undefined' ? document : null;
  const scope = root || doc;
  if (!scope || typeof scope.querySelectorAll !== 'function') return;
  chkAnimRoots.add(scope);
  if (typeof IntersectionObserver === 'function') {
    chkObserver = new IntersectionObserver((entries) => {
      for (const e of entries) e.target.__chkVisible = e.isIntersecting;
    });
  }
  const targets = chkCollect();
  if (!targets.length) return;
  chkDraw(targets, 0.12, 0.12); // quadro inicial do app
  if (chkReducedMotion()) return;
  if (typeof requestAnimationFrame !== 'function') return;
  const loop = (now) => {
    chkAnimRaf = 0;
    if (!chkDocHidden()) {
      chkDraw(
        chkCollect(),
        ((now || 0) % CHK_ANIM_MS) / CHK_ANIM_MS,
        ((now || 0) % CHK_FAST_MS) / CHK_FAST_MS,
      );
    }
    chkAnimRaf = requestAnimationFrame(loop);
  };
  chkAnimRaf = requestAnimationFrame(loop);
}

// ── Firestore (via sdkHandles, padrão de comments.js) ───────────────────────
let sdkCache = null;
async function sdk() {
  if (!sdkCache) sdkCache = await F.sdkHandles();
  return sdkCache;
}

/** Check-ins de um mês: query em checkins/ por faixa de docId
 *  yyyy-MM-01..yyyy-MM-31 (o ID do documento É a data, igual ao app).
 *  Devolve mapa 'yyyy-MM-dd' -> { status: 'done'|'recovered', xpAwarded }. */
export async function loadMonthCheckins(uid, year, month) {
  const { db, fsM } = await sdk();
  const first = dateKeyOf(year, month, 1);
  const last = dateKeyOf(year, month, daysInMonth(year, month));
  const docId = typeof fsM.documentId === 'function' ? fsM.documentId() : fsM.FieldPath.documentId();
  const q = fsM.query(
    fsM.collection(db, 'users_xp', uid, 'checkins'),
    fsM.where(docId, '>=', first),
    fsM.where(docId, '<=', last),
  );
  const snap = await fsM.getDocs(q);
  const out = {};
  snap.forEach((d) => {
    const data = d.data() || {};
    out[d.id] = { status: data.status === 'recovered' ? 'recovered' : 'done', xpAwarded: Number(data.xpAwarded) || 0 };
  });
  return out;
}

/** Equipa/desequipa uma recompensa do check-in. Espelha
 *  CheckinService.setEquippedReward: só grava se o usuário REALMENTE
 *  desbloqueou (recorde ou mês completo, lido do servidor); null
 *  desequipa com deleteField. set+merge em users_xp (o campo não está
 *  em xpProtectedKeys). Devolve true se gravou. */
export async function setEquippedCheckinReward(uid, storageKey) {
  if (!uid) return false;
  try {
    const { db, fsM } = await sdk();
    const ref = fsM.doc(db, 'users_xp', uid);
    if (storageKey == null) {
      await fsM.setDoc(ref, { equippedCheckinRewardId: fsM.deleteField() }, { merge: true });
      return true;
    }
    const def = CHECKIN_REWARDS.find((d) => d.storageKey === storageKey);
    if (!def) return false;
    const xp = await F.getXpProfile(uid).catch(() => null);
    const longest = Number(xp?.longestCheckinStreak) || 0;
    const completed = hasCompletedMonthData(xp);
    if (!isUnlocked(def, longest, completed)) return false;
    await fsM.setDoc(ref, { equippedCheckinRewardId: storageKey }, { merge: true });
    return true;
  } catch { return false; }
}

// ── CSS ─────────────────────────────────────────────────────────────────────
export const CHECKIN_CSS = `
.checkin{max-width:640px;margin:0 auto}
.checkin-hero{display:flex;gap:14px;align-items:center;padding:14px;border-radius:22px;background:linear-gradient(180deg,rgba(42,17,0,.78),rgba(5,5,5,.9));border:1px solid rgba(255,145,0,.45);box-shadow:0 0 26px rgba(255,107,0,.14)}
.checkin-hero__art{flex:0 0 64px;width:64px;height:64px;border-radius:50%;background:linear-gradient(135deg,#FF9100,#CC3300);border:1.3px solid #FFB74D;display:flex;align-items:center;justify-content:center;overflow:hidden}
.checkin-hero__art canvas{width:64px;height:64px}
.checkin-hero__num{font-size:34px;font-weight:900;line-height:1;letter-spacing:-1px;background:linear-gradient(180deg,#fff,#FFB74D);-webkit-background-clip:text;background-clip:text;color:transparent}
.checkin-hero__label{color:#FF9100;font-size:10px;font-weight:900;letter-spacing:1.6px}
.checkin-hero__pills{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.checkin-pill{padding:4px 10px;border-radius:20px;font-size:10px;font-weight:900;letter-spacing:.6px;color:#FF9100;background:rgba(255,145,0,.12);border:1px solid rgba(255,145,0,.45)}
.checkin-pill--done{color:#43B581;background:rgba(67,181,129,.12);border-color:rgba(67,181,129,.45)}
.checkin-msg{margin:12px 0 0;padding:10px 14px;border-radius:12px;font-size:13px;line-height:1.45;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12)}
.checkin-msg--ok{color:#B9F6CA;border-color:rgba(67,181,129,.5);background:rgba(67,181,129,.1)}
.checkin-msg--err{color:#FFCDD2;border-color:rgba(229,57,53,.5);background:rgba(229,57,53,.1)}
.checkin-banner{display:flex;gap:12px;align-items:flex-start;margin-top:12px;padding:14px 16px;border-radius:16px;color:rgba(255,255,255,.75);font-size:12px;line-height:1.4;background:rgba(229,57,53,.08);border:1px solid rgba(229,57,53,.35)}
.checkin-banner strong{color:#fff}
.checkin-btn{display:flex;align-items:center;justify-content:center;gap:10px;width:100%;height:58px;margin-top:12px;border:0;border-radius:18px;background:#FF6B00;color:#fff;font-size:14.5px;font-weight:900;letter-spacing:.3px;cursor:pointer;box-shadow:0 0 18px rgba(255,107,0,.35)}
.checkin-btn:disabled{background:#1A1A1A;color:rgba(255,255,255,.4);box-shadow:none;cursor:default}
.checkin-progress{margin-top:12px;padding:12px;border-radius:18px;background:rgba(8,8,8,.85);border:1px solid rgba(255,145,0,.2)}
.checkin-progress__label{color:rgba(255,145,0,.9);font-size:9.5px;font-weight:900;letter-spacing:1.8px}
.checkin-progress__name{color:#fff;font-size:15px;font-weight:900;margin-top:3px}
.checkin-progress__sub{color:rgba(255,255,255,.5);font-size:11.5px;margin-top:2px}
.checkin-progress__bar{height:8px;border-radius:8px;background:#1A1A1A;overflow:hidden;margin-top:10px}
.checkin-progress__fill{height:8px;background:linear-gradient(90deg,#CC4400,#FF9100)}
.checkin-calendar{margin-top:12px;padding:12px 12px 10px;border-radius:20px;background:linear-gradient(135deg,rgba(26,13,0,.72),rgba(5,5,5,.86));border:1px solid rgba(255,145,0,.28)}
.checkin-cal__head{display:flex;align-items:center;justify-content:space-between}
.checkin-cal__nav{border:0;background:none;color:rgba(255,255,255,.7);font-size:20px;cursor:pointer;padding:4px 8px}
.checkin-cal__nav:disabled{color:rgba(255,255,255,.15);cursor:default}
.checkin-cal__title{color:#fff;font-size:13px;font-weight:900;letter-spacing:1.6px;text-align:center}
.checkin-cal__count{color:rgba(255,145,0,.85);font-size:10px;font-weight:700;letter-spacing:.6px;text-align:center;margin-top:1px}
.checkin-cal__weekdays,.checkin-cal__week{display:grid;grid-template-columns:repeat(7,1fr)}
.checkin-cal__weekdays{margin-top:6px}
.checkin-cal__weekdays span{text-align:center;color:rgba(255,255,255,.32);font-size:10px;font-weight:800}
.checkin-cal__day{display:flex;align-items:center;justify-content:center;aspect-ratio:1.3}
.checkin-cal__day span{display:flex;align-items:center;justify-content:center;width:100%;max-width:34px;aspect-ratio:1;border-radius:50%;font-size:11px;font-weight:800;color:rgba(255,255,255,.85);border:1.4px solid transparent}
.checkin-cal__day--done span{background:linear-gradient(135deg,#FF9100,#CC4400);border-color:#FFB74D;color:#fff;box-shadow:0 0 10px rgba(255,107,0,.45)}
.checkin-cal__day--today span{background:rgba(255,145,0,.22);border-color:#FF9100;color:#fff;box-shadow:0 0 12px rgba(255,107,0,.4)}
.checkin-cal__day--missed span{background:rgba(229,57,53,.12);border-color:rgba(229,57,53,.65);color:#E53935;cursor:pointer}
.checkin-cal__day--future span{border-color:#262626;color:rgba(255,255,255,.25)}
.checkin-cal__day--before-start span{color:rgba(255,255,255,.12)}
.checkin-cal__legend{display:flex;flex-wrap:wrap;gap:12px;margin-top:6px}
.checkin-cal__legend span{display:flex;align-items:center;gap:5px;color:rgba(255,255,255,.5);font-size:10px}
.checkin-cal__legend i{width:9px;height:9px;border-radius:50%;display:inline-block}
.checkin-vault{margin-top:12px;padding:12px;border-radius:18px;background:rgba(8,8,8,.85);border:1px solid rgba(255,145,0,.2)}
.checkin-vault__head{display:flex;align-items:center;gap:8px;color:#FF9100;font-size:10px;font-weight:900;letter-spacing:1.6px}
.checkin-vault__count{margin-left:auto;color:rgba(255,255,255,.5);font-size:11px;font-weight:800;letter-spacing:0}
.checkin-vault__grid{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:10px}
.checkin-vault__tile{position:relative;padding:6px 4px;border-radius:14px;text-align:center;cursor:pointer;background:#111;border:1px solid #232323;color:#fff}
.checkin-vault__tile--unlocked{background:linear-gradient(180deg,rgba(255,145,0,.16),#0A0A0A)}
.checkin-vault__tile--equipped{border-width:1.6px}
.checkin-vault__tile canvas{width:42px;height:42px}
.checkin-vault__tile--locked canvas{opacity:.45;filter:grayscale(1)}
.checkin-vault__name{font-size:10.5px;font-weight:900;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.checkin-vault__rarity{font-size:9px;font-weight:700}
.checkin-vault__lock{position:absolute;top:4px;right:5px;font-size:11px;color:rgba(255,255,255,.35)}
.checkin-vault__check{position:absolute;top:4px;right:5px;font-size:12px}
.checkin-modal{position:fixed;inset:0;z-index:60;display:flex;align-items:flex-end;justify-content:center;background:rgba(0,0,0,.72);padding:16px}
.checkin-sheet{width:100%;max-width:340px;padding:22px 20px;border-radius:20px;background:#0A0A0A;border:1.2px solid rgba(255,145,0,.6);color:#fff;text-align:center}
.checkin-sheet--recover{border-top:2px solid #E53935}
.checkin-sheet h2{font-size:16px;font-weight:800;margin:12px 0 8px}
.checkin-sheet p{color:rgba(255,255,255,.6);font-size:12.5px;line-height:1.45;margin:0 0 8px}
.checkin-sheet__art{width:88px;height:88px;margin:0 auto}
.checkin-sheet__art canvas{width:88px;height:88px}
.checkin-sheet__meta{color:#FF9100;font-size:9.5px;font-weight:900;letter-spacing:1.3px}
.checkin-sheet__bonus{color:#FFCA28;font-size:11px;font-weight:800}
.checkin-sheet__btn{display:flex;align-items:center;justify-content:center;width:100%;height:42px;margin-top:16px;border:0;border-radius:13px;font-size:13px;font-weight:900;cursor:pointer;text-decoration:none;color:#fff;background:#FF6B00}
.checkin-sheet__btn--gold{background:#F2B705;color:rgba(0,0,0,.85)}
.checkin-sheet__btn:disabled{background:#1A1A1A;color:rgba(255,255,255,.4);cursor:default}
.checkin-sheet__ghost{display:inline-block;margin-top:10px;border:0;background:none;color:rgba(255,255,255,.4);font-size:13px;cursor:pointer}
.checkin-sheet__ok{width:40px;height:40px;margin:0 auto;border-radius:50%;background:linear-gradient(135deg,#43B581,#2E9464);display:flex;align-items:center;justify-content:center;font-size:20px;color:#fff}
.checkin-sheet__xp{color:#FF9100;font-size:11.5px;font-weight:700;margin-top:3px}
.checkin-sheet__streak{display:inline-block;margin-top:8px;padding:5px 10px;border-radius:16px;background:rgba(255,107,0,.12);border:1px solid rgba(255,145,0,.4);color:#FF9100;font-size:10.5px;font-weight:800}
`;

function ensureCss() {
  if (typeof document === 'undefined') return;
  if (document.getElementById('checkin-css')) return;
  const style = document.createElement('style');
  style.id = 'checkin-css';
  style.textContent = CHECKIN_CSS;
  document.head.appendChild(style);
}

// ── Página ──────────────────────────────────────────────────────────────────
const inviteHtml = `<div class="wrap narrow"><nav class="crumbs" aria-label="Você está em"><a href="/" data-link>Início</a><span>Check-in</span></nav>
  <h1 class="page-title">Check-in Diário</h1>
  <div class="empty"><h2>Entre para fazer seu check-in</h2>
  <p>O check-in diário, a sequência e as recompensas são os mesmos do aplicativo Horizonte News.</p>
  <div class="empty__actions"><a class="btn" href="/entrar?next=/checkin" data-link>Entrar</a><a class="btn btn--ghost" href="/cadastro" data-link>Criar conta</a></div></div></div>`;

const loadErrorHtml = `<div class="wrap"><div class="empty"><h2>Não foi possível carregar o check-in</h2>
  <p>Verifique sua conexão e tente novamente.</p><button class="btn" data-checkin-retry>Tentar novamente</button></div></div>`;

/** Monta a página /checkin dentro de host.$app. host segue o padrão das
 *  telas de conta: { $app, setMeta, navigate, cleanup, current }.
 *  Devolve a função de cleanup (também registrada em host.cleanup). */
export async function mountCheckinPage(host) {
  const { $app, current } = host;
  const cleanups = [];
  const cleanup = () => { stopCheckinRewardAnim(); for (const fn of cleanups.splice(0)) { try { fn(); } catch { /* ignora */ } } };
  if (Array.isArray(host.cleanup)) host.cleanup.push(cleanup);

  ensureCss();
  let user = null;
  try { user = await F.currentUser(); } catch { if (current()) $app.innerHTML = loadErrorHtml; return cleanup; }
  if (!current()) return cleanup;
  if (!user) { $app.innerHTML = inviteHtml; return cleanup; }
  const uid = user.uid;

  const now = new Date();
  const state = {
    year: now.getFullYear(), month: now.getMonth() + 1,
    xp: null, statuses: {}, loading: true, error: '',
    checkingIn: false, recoveringKey: null,
    sheet: null, // {type:'success', result} | {type:'recover', date} | {type:'reward', key}
    msg: null, // {text, kind}
    recoverBatchXp: 0, recoverBatchDays: 0,
  };
  const todayISO = () => todayLocalDate();
  const isCurrentMonth = () => state.year === now.getFullYear() && state.month === now.getMonth() + 1;
  const streaks = () => computeStreaks(
    Object.fromEntries(Object.entries(state.statuses).map(([k, v]) => [k, v.status])),
    todayISO(),
  );
  const currentStreak = () => Number(state.xp?.checkinStreak) || 0;
  const longestStreak = () => Number(state.xp?.longestCheckinStreak) || 0;
  const completedMonth = () => hasCompletedMonthData(state.xp);
  const firstDate = () => (typeof state.xp?.checkinFirstDate === 'string' ? state.xp.checkinFirstDate : null);
  const todayDone = () => {
    const t = todayISO();
    return state.statuses[t]?.status === 'done' || state.statuses[t]?.status === 'recovered'
      || state.xp?.lastCheckinDate === t;
  };
  const recoverableCount = () => countRecoverableDays(
    Object.fromEntries(Object.entries(state.statuses).map(([k, v]) => [k, v.status])),
    todayISO(), firstDate(),
  );

  async function loadMonth() {
    state.loading = true;
    render();
    try {
      const [xp, statuses] = await Promise.all([
        F.getXpProfile(uid).catch(() => null),
        loadMonthCheckins(uid, state.year, state.month).catch(() => ({})),
      ]);
      if (!current()) return;
      if (xp) state.xp = xp;
      state.statuses = statuses;
      state.loading = false;
      state.error = '';
    } catch {
      if (!current()) return;
      state.loading = false;
      state.error = 'Não foi possível carregar o calendário. Tente novamente.';
    }
    render();
  }

  function paintArts(root) {
    if (!root || typeof root.querySelectorAll !== 'function') return;
    paintCheckinRewardCanvases(root);
    startCheckinRewardAnim(root);
  }

  function heroHtml() {
    const streak = currentStreak();
    const longest = longestStreak();
    const equipped = state.xp?.equippedCheckinRewardId
      ? defForStorageKey(state.xp.equippedCheckinRewardId) : null;
    return `<section class="checkin-hero">
      <div class="checkin-hero__art">${equipped
        ? `<canvas data-checkin-art="${esc(equipped.storageKey)}" width="64" height="64" aria-label="${esc(equipped.name)}"></canvas>`
        : '<span style="font-size:22px" aria-hidden="true">🔥</span>'}</div>
      <div style="min-width:0;flex:1">
        <div><span class="checkin-hero__num">${streak}</span> <span class="checkin-hero__label">${streak === 1 ? 'DIA SEGUIDO' : 'DIAS SEGUIDOS'}</span></div>
        <div class="checkin-hero__pills">
          <span class="checkin-pill">🏆 Recorde ${longest}</span>
          ${todayDone() ? '<span class="checkin-pill checkin-pill--done">✓ FEITO HOJE</span>' : ''}
        </div>
      </div>
    </section>`;
  }

  function progressHtml() {
    const next = nextLocked(longestStreak(), completedMonth(), state.year, state.month);
    const progress = progressToNext(currentStreak(), longestStreak(), completedMonth(), state.year, state.month);
    const remaining = next ? Math.max(0, next.requiredStreak - currentStreak()) : 0;
    return `<section class="checkin-progress">
      <div class="checkin-progress__label">${next ? 'PRÓXIMA RECOMPENSA' : 'COLEÇÃO COMPLETA'}</div>
      <div class="checkin-progress__name">${next ? esc(next.name) : 'Você conquistou todas as recompensas!'}</div>
      ${next ? `<div class="checkin-progress__sub">${remaining === 0 ? 'Faça o check-in de hoje para desbloquear' : `Faltam ${remaining} ${remaining === 1 ? 'dia' : 'dias'} · ${next.requiredStreak} dias seguidos`}</div>` : ''}
      <div class="checkin-progress__bar"><div class="checkin-progress__fill" style="width:${Math.round(progress * 100)}%"></div></div>
    </section>`;
  }

  function calendarHtml() {
    const weeks = monthMatrix(state.year, state.month);
    const statuses = Object.fromEntries(Object.entries(state.statuses).map(([k, v]) => [k, v.status]));
    const doneCount = Object.values(statuses).filter((s) => s === 'done' || s === 'recovered').length;
    const cells = weeks.map((week) => `<div class="checkin-cal__week">${week.map((d) => {
      if (d == null) return '<div class="checkin-cal__day"><span style="visibility:hidden">0</span></div>';
      const key = dateKeyOf(state.year, state.month, d);
      const status = classifyDay(key, statuses, todayISO(), firstDate());
      const cls = status === 'done' || status === 'recovered' ? 'checkin-cal__day--done'
        : status === 'today' ? 'checkin-cal__day--today'
        : status === 'missed' ? 'checkin-cal__day--missed'
        : status === 'future' ? 'checkin-cal__day--future' : 'checkin-cal__day--before-start';
      const label = status === 'done' || status === 'recovered' ? '🔥' : status === 'missed' ? '✕' : String(d);
      return `<div class="checkin-cal__day ${cls}"><span ${status === 'missed' ? `role="button" tabindex="0" data-checkin-day="${key}" aria-label="Dia ${d}, perdido — tocar para recuperar"` : ''}>${label}</span></div>`;
    }).join('')}</div>`).join('');
    return `<section class="checkin-calendar">
      <div class="checkin-cal__head">
        <button type="button" class="checkin-cal__nav" data-checkin-prev aria-label="Mês anterior">‹</button>
        <div><div class="checkin-cal__title">${esc(monthLabel(state.year, state.month))}</div>
        <div class="checkin-cal__count">${doneCount} ${doneCount === 1 ? 'dia' : 'dias'} no mês</div></div>
        <button type="button" class="checkin-cal__nav" data-checkin-next ${isCurrentMonth() ? 'disabled' : ''} aria-label="Próximo mês">›</button>
      </div>
      <div class="checkin-cal__weekdays">${['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((w) => `<span>${w}</span>`).join('')}</div>
      ${cells}
      <div class="checkin-cal__legend">
        <span><i style="background:#FF9100"></i>Feito</span>
        <span><i style="background:#FF6B00"></i>Hoje</span>
        <span><i style="background:#E53935"></i>Perdido</span>
        <span><i style="background:#3A3A3A"></i>Futuro</span>
      </div>
    </section>`;
  }

  function vaultHtml() {
    const list = milestonesForMonth(state.year, state.month);
    const longest = longestStreak();
    const done = completedMonth();
    const unlockedCount = list.filter((r) => isUnlocked(r, longest, done)).length;
    const tiles = list.map((r) => {
      const unlocked = isUnlocked(r, longest, done);
      const equipped = state.xp?.equippedCheckinRewardId === r.storageKey;
      const border = equipped ? ` style="border-color:${r.accentColor}"` : '';
      return `<button type="button" class="checkin-vault__tile${unlocked ? ' checkin-vault__tile--unlocked' : ' checkin-vault__tile--locked'}${equipped ? ' checkin-vault__tile--equipped' : ''}" data-checkin-reward="${esc(r.storageKey)}"${border}>
        ${equipped ? `<span class="checkin-vault__check" style="color:${r.accentColor}">✓</span>` : !unlocked ? '<span class="checkin-vault__lock">🔒</span>' : ''}
        <canvas data-checkin-art="${esc(r.storageKey)}" data-checkin-locked="${unlocked ? '0' : '1'}" width="42" height="42" aria-label="${esc(r.name)}"></canvas>
        <div class="checkin-vault__name">${unlocked ? esc(r.name) : `${r.requiredStreak} dias`}</div>
        <div class="checkin-vault__rarity" style="color:${unlocked ? r.accentColor : 'rgba(255,255,255,.25)'}">${unlocked ? rarityLabel(r) : 'Bloqueado'}</div>
      </button>`;
    }).join('');
    return `<section class="checkin-vault">
      <div class="checkin-vault__head">💎 COFRE DE RECOMPENSAS <span class="checkin-vault__count">${unlockedCount}/${list.length}</span></div>
      <div class="checkin-vault__grid">${tiles}</div>
    </section>`;
  }

  function sheetHtml() {
    const s = state.sheet;
    if (!s) return '';
    if (s.type === 'success') {
      const r = s.result;
      const xpGained = Number(r.baseXp ?? r.xp ?? 0) || 0;
      const bonusXp = Number(r.bonusXp) || 0;
      const streak = Number(r.streak) || 0;
      const reward = r.reward ? defForStorageKey(r.reward.id) : null;
      return `<div class="checkin-modal" data-checkin-overlay><div class="checkin-sheet" role="dialog" aria-modal="true" aria-label="Check-in realizado">
        <div class="checkin-sheet__ok">✓</div>
        <h2>Check-in realizado!</h2>
        <div class="checkin-sheet__xp">+${xpGained} XP</div>
        ${bonusXp > 0 ? `<div class="checkin-sheet__bonus">Bônus de sequência: +${bonusXp} XP</div>` : ''}
        <div><span class="checkin-sheet__streak">🔥 Sequência: ${streak} ${streak === 1 ? 'dia' : 'dias'}</span></div>
        ${reward ? `<div style="margin-top:10px;padding:8px;border-radius:12px;background:${rgba(reward.accentColor, 0.1)};border:1px solid ${rgba(reward.accentColor, 0.5)}">
          <div style="color:${reward.accentColor};font-size:7px;font-weight:900;letter-spacing:1px">RECOMPENSA DESBLOQUEADA</div>
          <div style="font-weight:900;font-size:11px">${esc(reward.name)}</div>
          <div style="color:rgba(255,255,255,.54);font-size:8.5px">Veja no Cofre de Recompensas.</div></div>` : ''}
        <button type="button" class="checkin-sheet__btn" data-checkin-close>Continuar</button>
      </div></div>`;
    }
    if (s.type === 'recover') {
      const dayLabel = `${s.date.slice(8, 10)}/${s.date.slice(5, 7)}`;
      const premium = isPremiumActive(state.xp);
      return `<div class="checkin-modal" data-checkin-overlay><div class="checkin-sheet checkin-sheet--recover" role="dialog" aria-modal="true" aria-label="Recuperar dia perdido">
        <div class="checkin-sheet__ok" style="background:rgba(229,57,53,.15);border:1px solid rgba(229,57,53,.5);color:#E53935">✕</div>
        <h2>Você perdeu o check-in de ${esc(dayLabel)}</h2>
        ${premium
          ? '<p>Como Premium, você recupera este dia na hora, sem anúncio.</p>'
          : '<p>Na web não há anúncio para assistir: a recuperação é feita no aplicativo Horizonte News, assistindo a um anúncio — ou assinando o Premium, que recupera na hora.</p>'}
        ${premium
          ? `<button type="button" class="checkin-sheet__btn checkin-sheet__btn--gold" data-checkin-recover="${esc(s.date)}" ${state.recoveringKey ? 'disabled' : ''}>${state.recoveringKey ? 'Recuperando…' : '⚡ Recuperar agora (Premium)'}</button>`
          : `<a class="checkin-sheet__btn" href="${esc(CONFIG.playStoreUrl)}" target="_blank" rel="noopener">Abrir no app para recuperar</a>
             <a class="checkin-sheet__ghost" href="/premium" data-link>Ver planos Premium</a>`}
        <br><button type="button" class="checkin-sheet__ghost" data-checkin-close>Agora não</button>
      </div></div>`;
    }
    if (s.type === 'reward') {
      const def = defForStorageKey(s.key, state.year, state.month);
      if (!def) return '';
      const unlocked = isUnlocked(def, longestStreak(), completedMonth());
      const equipped = state.xp?.equippedCheckinRewardId === def.storageKey;
      const missing = Math.max(0, def.requiredStreak - longestStreak());
      return `<div class="checkin-modal" data-checkin-overlay><div class="checkin-sheet" role="dialog" aria-modal="true" aria-label="${esc(def.name)}" style="border-color:${rgba(def.accentColor, 0.6)}">
        <div class="checkin-sheet__art"><canvas data-checkin-art="${esc(def.storageKey)}" width="88" height="88" aria-label="${esc(def.name)}"></canvas></div>
        <h2>${esc(def.name)}</h2>
        <div class="checkin-sheet__meta" style="color:${def.accentColor}">${kindLabel(def)} · ${rarityLabel(def).toUpperCase()} · ${def.requiredStreak} DIAS</div>
        <p style="margin-top:10px">${unlocked ? esc(def.description) : `Alcance ${def.requiredStreak} dias seguidos para desbloquear.${missing > 0 ? ` Faltam ${missing}.` : ''}`}</p>
        ${def.bonusXp > 0 ? `<div class="checkin-sheet__bonus">${unlocked ? `Conquistada aos ${def.requiredStreak} dias · +${def.bonusXp} XP` : `Bônus do marco: +${def.bonusXp} XP`}</div>` : ''}
        <button type="button" class="checkin-sheet__btn" style="background:${unlocked ? def.accentColor : '#1A1A1A'};color:${unlocked ? 'rgba(0,0,0,.85)' : 'rgba(255,255,255,.4)'}" data-checkin-equip="${esc(def.storageKey)}" ${unlocked ? '' : 'disabled'}>${!unlocked ? 'Bloqueado' : equipped ? 'Desequipar' : 'Equipar'}</button>
        <br><button type="button" class="checkin-sheet__ghost" data-checkin-close>Fechar</button>
      </div></div>`;
    }
    return '';
  }

  function render() {
    if (!current()) return;
    if (state.loading) {
      $app.innerHTML = `<div class="wrap checkin"><nav class="crumbs" aria-label="Você está em"><a href="/" data-link>Início</a><span>Check-in</span></nav><h1 class="page-title">Check-in Diário</h1><p class="muted">Carregando seu calendário…</p></div>`;
      return;
    }
    const n = recoverableCount();
    $app.innerHTML = `<div class="wrap checkin"><nav class="crumbs" aria-label="Você está em"><a href="/" data-link>Início</a><span>Check-in</span></nav>
      <h1 class="page-title">Check-in Diário</h1>
      ${heroHtml()}
      ${state.msg ? `<p class="checkin-msg checkin-msg--${state.msg.kind}" role="status">${esc(state.msg.text)}</p>` : ''}
      ${n > 0 ? `<div class="checkin-banner"><span aria-hidden="true">⚠️</span><span><strong>Você tem ${n} ${n === 1 ? 'dia perdido' : 'dias perdidos'}.</strong> Toque em um dia vermelho no calendário para recuperar.</span></div>` : ''}
      <button type="button" class="checkin-btn" data-checkin-do ${todayDone() || state.checkingIn ? 'disabled' : ''}>${state.checkingIn ? 'Fazendo check-in…' : todayDone() ? '✓ Check-in já realizado hoje' : '🔥 Fazer check-in de hoje'}</button>
      ${calendarHtml()}
      ${progressHtml()}
      ${vaultHtml()}
      ${state.error ? `<p class="checkin-msg checkin-msg--err" role="alert">${esc(state.error)}</p>` : ''}
      ${sheetHtml()}
    </div>`;
    paintArts($app);
  }

  async function handleCheckIn() {
    if (state.checkingIn || todayDone()) return;
    state.checkingIn = true;
    state.msg = null;
    render();
    const res = await doCheckin();
    if (!current()) return;
    state.checkingIn = false;
    if (!res) {
      state.msg = { text: 'Não foi possível fazer o check-in agora. Tente novamente.', kind: 'err' };
      render();
      return;
    }
    if (res.reason === 'already_done' || res.reason === 'already_credited') {
      state.msg = { text: 'Você já fez o check-in de hoje!', kind: 'ok' };
      render();
      return;
    }
    if (res.reason === 'clock_invalid') {
      state.msg = { text: 'Confira a data e a hora do seu aparelho (deixe no automático) e tente novamente.', kind: 'err' };
      render();
      return;
    }
    if (res.credited === false) {
      state.msg = { text: 'Não foi possível fazer o check-in agora. Tente novamente.', kind: 'err' };
      render();
      return;
    }
    state.sheet = { type: 'success', result: res };
    await loadMonth();
  }

  async function handleRecover(dateISO) {
    if (state.recoveringKey) return;
    if (!isPremiumActive(state.xp)) return; // não-Premium nunca chama o endpoint
    if (!isRecoverableDay(dateISO, todayISO())) {
      state.msg = { text: 'Esse dia não pode mais ser recuperado.', kind: 'err' };
      state.sheet = null;
      render();
      return;
    }
    state.recoveringKey = dateISO;
    render();
    const res = await postWorker('/v1/xp/checkin/recover', { date: dateISO, today: todayISO() });
    if (!current()) return;
    state.recoveringKey = null;
    state.sheet = null;
    if (!res) {
      state.msg = { text: 'Não foi possível recuperar o dia agora.', kind: 'err' };
      render();
      return;
    }
    if (res.reason === 'already_done' || res.reason === 'already_credited') {
      state.msg = { text: 'Esse dia já foi recuperado.', kind: 'ok' };
      render();
      return;
    }
    if (res.credited === false) {
      state.msg = { text: 'Não foi possível recuperar o dia agora.', kind: 'err' };
      render();
      return;
    }
    const xp = Number(res.xp) || 0;
    state.recoverBatchXp += xp;
    state.recoverBatchDays += 1;
    state.msg = {
      text: `+${state.recoverBatchXp} XP · ${state.recoverBatchDays === 1 ? 'Dia recuperado' : `${state.recoverBatchDays} dias recuperados`}`,
      kind: 'ok',
    };
    await loadMonth();
    setTimeout(() => { state.recoverBatchXp = 0; state.recoverBatchDays = 0; }, 2000);
  }

  async function handleEquip(storageKey) {
    const equipped = state.xp?.equippedCheckinRewardId === storageKey;
    const ok = await setEquippedCheckinReward(uid, equipped ? null : storageKey);
    if (!current()) return;
    state.sheet = null;
    if (!ok) {
      state.msg = { text: 'Não foi possível equipar agora.', kind: 'err' };
      render();
      return;
    }
    const def = defForStorageKey(storageKey);
    state.msg = { text: equipped ? 'Recompensa desequipada.' : `${def ? def.name : 'Recompensa'} equipada!`, kind: 'ok' };
    try { state.xp = await F.getXpProfile(uid); } catch { /* mantém o perfil atual */ }
    render();
  }

  const onClick = async (e) => {
    if (e.target.closest('[data-checkin-retry]')) { await loadMonth(); return; }
    if (e.target.closest('[data-checkin-do]')) { await handleCheckIn(); return; }
    if (e.target.closest('[data-checkin-prev]')) {
      state.month -= 1;
      if (state.month < 1) { state.month = 12; state.year -= 1; }
      state.sheet = null; await loadMonth(); return;
    }
    if (e.target.closest('[data-checkin-next]') && !isCurrentMonth()) {
      state.month += 1;
      if (state.month > 12) { state.month = 1; state.year += 1; }
      state.sheet = null; await loadMonth(); return;
    }
    const dayEl = e.target.closest('[data-checkin-day]');
    if (dayEl) {
      const key = dayEl.getAttribute('data-checkin-day');
      const statuses = Object.fromEntries(Object.entries(state.statuses).map(([k, v]) => [k, v.status]));
      if (classifyDay(key, statuses, todayISO(), firstDate()) === 'missed') {
        state.sheet = { type: 'recover', date: key };
        render();
      }
      return;
    }
    const rewardEl = e.target.closest('[data-checkin-reward]');
    if (rewardEl) { state.sheet = { type: 'reward', key: rewardEl.getAttribute('data-checkin-reward') }; render(); return; }
    const equipEl = e.target.closest('[data-checkin-equip]');
    if (equipEl) { await handleEquip(equipEl.getAttribute('data-checkin-equip')); return; }
    const recoverEl = e.target.closest('[data-checkin-recover]');
    if (recoverEl) { await handleRecover(recoverEl.getAttribute('data-checkin-recover')); return; }
    if (e.target.closest('[data-checkin-close]') || e.target.classList?.contains('checkin-modal')) {
      state.sheet = null; render(); return;
    }
  };
  $app.addEventListener('click', onClick);
  cleanups.push(() => $app.removeEventListener('click', onClick));

  const onKey = (e) => {
    if (e.key === 'Escape' && state.sheet) { state.sheet = null; render(); }
  };
  addEventListener('keydown', onKey);
  cleanups.push(() => removeEventListener('keydown', onKey));

  // Perfil muda (XP ganho, recompensa equipada no app): repinta sem recarregar.
  try {
    const off = await F.watchXpProfile(uid, (d) => {
      if (!current()) return;
      if (d) { state.xp = d; render(); }
    });
    if (typeof off === 'function') cleanups.push(off);
  } catch { /* sem tempo real: a página continua com os dados carregados */ }

  await loadMonth();
  return cleanup;
}
