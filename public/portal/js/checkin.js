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
import { paintCheckinCanvas } from './checkin-art.js';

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

/** Cor hex (#RRGGBB ou #RGB) + opacidade -> 'rgba(r,g,b,a)'. Usada nas bordas e
 *  fundos da janela de recompensa e do check-in realizado. */
export const rgba = (hex, alpha = 1) => {
  let h = String(hex || '').replace('#', '').trim();
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  if (!/^[0-9a-fA-F]{6}$/.test(h) || Number.isNaN(n)) return `rgba(255,145,0,${alpha})`;
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
};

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

// ── Arte ────────────────────────────────────────────────────────────────
// Porte fiel dos CustomPainters do app (lib/widgets/checkin_reward_painters.dart),
// em checkin-art.js. Tempo igual ao do app: t = segundos / 6, sem wrap.
export const CHK_ANIM_MS = 6000; // t vale 1.0 a cada 6 s (Ticker do app)

/** Desenha o emblema `def` no canvas. `time` = segundos / 6 (sem wrap).
 *  Bloqueado: quadro congelado (t = 0), escurecido como o ColorFilter do app. */
export function drawCheckinRewardArt(canvas, def, { locked = false, time = 0 } = {}) {
  if (!canvas || typeof canvas.getContext !== 'function') return false;
  const safe = (def && typeof def === 'object' && (def.motif || def.id)) ? def : CHECKIN_REWARDS[0];
  return paintCheckinCanvas(canvas, safe.id || safe.motif, safe.accentColor, time, locked);
}

/** Pinta todos os canvas[data-checkin-art] de um elemento (mesmo padrão
 *  de paintPremiumAvatarCanvases). Sem canvas, não faz nada. */
export function paintCheckinRewardCanvases(root, { time = 0.12 } = {}) {
  if (!root || typeof root.querySelectorAll !== 'function') return;
  for (const cv of root.querySelectorAll('canvas[data-checkin-art]')) {
    try {
      const key = typeof cv.getAttribute === 'function'
        ? cv.getAttribute('data-checkin-art') : cv.dataset?.checkinArt;
      const def = defForStorageKey(key) || CHECKIN_REWARDS.find((d) => d.id === key);
      if (!def) continue;
      const locked = (typeof cv.getAttribute === 'function'
        ? cv.getAttribute('data-checkin-locked') : cv.dataset?.checkinLocked) === '1';
      drawCheckinRewardArt(cv, def, { locked, time });
    } catch { /* arte indisponível: mantém o canvas sem desenho */ }
  }
}

// ── Animação (um único rAF global, molde de startPremiumAvatarAnim) ────────
// Como o cofre do app anima os 8 simultaneamente, o portal usa UM loop
// para todos os canvas[data-checkin-art] do documento, com o MESMO relógio
// do app: t = segundos / 6, sem wrap (Ticker cru). Quadro inicial 0.12, igual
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

function chkDraw(targets, t) {
  for (const { cv, def } of targets) {
    // Canvas removido do DOM ou fora da tela: pula (o IO atualiza a flag).
    if (typeof cv.isConnected === 'boolean' && !cv.isConnected) continue;
    if (cv.__chkVisible === false) continue;
    try { drawCheckinRewardArt(cv, def, { time: t }); } catch { /* mantém o quadro anterior */ }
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
  chkDraw(targets, 0.12); // quadro inicial do app
  if (chkReducedMotion()) return;
  if (typeof requestAnimationFrame !== 'function') return;
  const loop = (now) => {
    chkAnimRaf = 0;
    if (!chkDocHidden()) {
      chkDraw(chkCollect(), (now || 0) / CHK_ANIM_MS); // t sem wrap, como o Ticker do app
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
.checkin-hero__art{position:relative;flex:0 0 64px;width:64px;height:64px;border-radius:50%;background:linear-gradient(135deg,#FF9100,#CC3300);border:1.3px solid #FFB74D;display:flex;align-items:center;justify-content:center;overflow:hidden}
/* Recompensa equipada: sem disco laranja (o disco é só o fallback do app); halo laranja atrás, como no app. */
.checkin-hero__art--emblem{background:none;border:0;overflow:visible}
.checkin-hero__art--emblem::before{content:"";position:absolute;left:4px;top:4px;width:56px;height:56px;border-radius:50%;box-shadow:0 0 24px 3px rgba(255,107,0,.35);animation:chk-hero-glow 2.4s ease-in-out infinite alternate}
.checkin-hero__art--emblem canvas{position:relative}
@keyframes chk-hero-glow{from{opacity:.45}to{opacity:1}}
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
.checkin-vault__art{display:flex;justify-content:center;width:42px;height:42px;margin:0 auto}
.checkin-vault__tile--locked canvas{opacity:1} /* o escurecimento já é desenhado no canvas, como o ColorFilter do app */
.checkin-vault__name{font-size:10.5px;font-weight:900;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.checkin-vault__rarity{font-size:9px;font-weight:700}
.checkin-vault__lock{position:absolute;top:4px;right:5px;font-size:11px;color:rgba(255,255,255,.35)}
.checkin-vault__check{position:absolute;top:4px;right:5px;font-size:12px}
.checkin-modal{position:fixed;inset:0;z-index:60;display:flex;align-items:flex-end;justify-content:center;background:rgba(0,0,0,.72);padding:16px}
.checkin-sheet{width:100%;max-width:340px;padding:22px 20px;border-radius:20px;background:#0A0A0A;border:1.2px solid rgba(255,145,0,.6);color:#fff;text-align:center}
.checkin-sheet--recover{border-top:2px solid #E53935}
.checkin-sheet h2{font-size:16px;font-weight:800;margin:12px 0 8px}
.checkin-sheet p{color:rgba(255,255,255,.6);font-size:12.5px;line-height:1.45;margin:0 0 8px}
.checkin-sheet__art{display:flex;justify-content:center;width:88px;height:88px;margin:0 auto}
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
      <div class="checkin-hero__art${equipped ? ' checkin-hero__art--emblem' : ''}">${equipped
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
        <span class="checkin-vault__art"><canvas data-checkin-art="${esc(r.storageKey)}" data-checkin-locked="${unlocked ? '0' : '1'}" width="42" height="42" aria-label="${esc(r.name)}"></canvas></span>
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

  // O Worker pode ter creditado o check-in mesmo que a resposta tenha demorado/falhado
  // (conta nova = primeira chamada lenta). Antes de mostrar erro, relê o servidor.
  async function confirmTodayDone() {
    try {
      const [xp, statuses] = await Promise.all([
        F.getXpProfile(uid).catch(() => null),
        loadMonthCheckins(uid, state.year, state.month).catch(() => null),
      ]);
      if (!current()) return false;
      if (xp) state.xp = xp;
      if (statuses) state.statuses = statuses;
      return todayDone();
    } catch { return false; }
  }

  async function failCheckIn() {
    if (await confirmTodayDone()) {
      if (!current()) return;
      state.msg = { text: 'Check-in registrado! Sua sequência já foi atualizada.', kind: 'ok' };
      render();
      return;
    }
    if (!current()) return;
    state.msg = { text: 'Não foi possível fazer o check-in agora. Tente novamente.', kind: 'err' };
    render();
  }

  async function handleCheckIn() {
    if (state.checkingIn || todayDone()) return;
    state.checkingIn = true;
    state.msg = null;
    render();
    const res = await doCheckin();
    if (!current()) return;
    if (!res) {
      await failCheckIn();
      state.checkingIn = false;
      render();
      return;
    }
    state.checkingIn = false;
    if (res.reason === 'already_done' || res.reason === 'already_credited') {
      await confirmTodayDone();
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
      await failCheckIn();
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