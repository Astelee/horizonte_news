// XP creditado pelo servidor.
//
//   POST /v1/xp/like    — "curtida recebida" (+5 XP ao autor do comentário).
//   POST /v1/xp/read    — leitura de matéria (+5 XP, 1× por post).
//   POST /v1/xp/share   — compartilhamento (+15 XP, 1× por post).
//   POST /v1/xp/comment — comentário publicado (+20 XP, 1× por comentário).
//   POST /v1/xp/checkin — check-in diário (base 10 XP + bônus de marco).
//   POST /v1/xp/checkin/recover — recuperação de dia perdido (10 XP, sem bônus).
//   POST /v1/xp/online — heartbeat de tempo online do portal (2 XP/min, sem multiplicador).
//   POST /v1/xp/mission/claim — resgate de recompensa de missão diária no portal.
//
// Por que aqui e não no app: o crédito de XP não pode ser uma escrita
// liberada a qualquer usuário (era possível somar XP e trocar o nível
// de qualquer conta). O Worker confere a ação, soma o XP e grava um
// registro em `xp_ledger` na MESMA transação — o registro impede pagar
// de novo (farm de XP). Leitura/compartilhamento/comentário ainda
// multiplicam pelo tier Premium e por evento de XP ativo; check-in,
// curtida, tempo online e missão têm valores fixos, sem multiplicador.

import { HttpError, requireDocId, sha256Hex } from './util.js';

export const COMMENT_LIKE_XP = 5;
export const READ_XP = 5;
export const SHARE_XP = 15;
export const COMMENT_XP = 20;
export const CHECKIN_BASE_XP = 10;
export const SHARE_COOLDOWN_MS = 30_000;

// ── Tempo online (portal) + missões diárias ────────────────────────────────
//
// POST /v1/xp/online — heartbeat do portal: o SERVIDOR mede o tempo pelo
// próprio relógio (lastAtMs guardado em users_xp.onlineSync) e desconta os
// segundos que o app creditou no intervalo (totalSecondsOnline), então app
// e portal abertos juntos nunca ganham o mesmo minuto duas vezes. 2 XP por
// minuto completo, sem multiplicador, teto de 10 min por batimento.
// POST /v1/xp/mission/claim — resgata a recompensa de uma missão diária
// (o app resgata sozinho; o portal precisa do servidor porque o cliente
// não pode escrever XP). Recompensa sem multiplicador; não resgatada, a
// recompensa expira à meia-noite (reset preguiçoso em America/Fortaleza).
//
// Chaves de recompensa IGUAIS às do app (xp_service.dart _claimMissionReward):
// 'articles', 'comments', 'shares' e 'time' (minutos). Se o portal usasse
// outra chave ('minutes'), o app resgataria 'time' depois e pagaria 2×.

/** XP por minuto completo de tempo online (igual ao app, sem multiplicador). */
export const ONLINE_XP_PER_MINUTE = 2;
/** Teto de minutos creditados num único heartbeat (aba oculta não acumula). */
export const ONLINE_MAX_MINUTES_PER_HEARTBEAT = 10;

/** Missões diárias: chave do contador, meta, XP e chave em rewardsCollected. */
export const MISSION_DEFS = {
  articles: { key: 'articlesRead', target: 2, xp: 25, rewardKey: 'articles' },
  comments: { key: 'commentsPosted', target: 1, xp: 40, rewardKey: 'comments' },
  shares: { key: 'articlesShared', target: 1, xp: 15, rewardKey: 'shares' },
  minutes: { key: 'minutesOnline', target: 1, xp: 20, rewardKey: 'time' },
};

/** "Hoje" e hora em America/Fortaleza (UTC-3 fixo, sem DST), do relógio do servidor. */
const fortalezaFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Fortaleza', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
export function fortalezaParts(nowMs) {
  const parts = {};
  for (const p of fortalezaFmt.formatToParts(new Date(nowMs))) {
    if (p.type !== 'literal') parts[p.type] = p.value;
  }
  return { dateKey: `${parts.year}-${parts.month}-${parts.day}`, hour: parts.hour, minute: parts.minute };
}

function emptyDailyMissions() {
  return { articlesRead: 0, commentsPosted: 0, articlesShared: 0, minutesOnline: 0, rewardsCollected: [] };
}

/** Reset diário preguiçoso: se lastMissionReset != hoje (Fortaleza), zera
 *  dailyMissions e aponta o reset para hoje. Devolve { dailyMissions,
 *  lastMissionReset, reset }. NÃO toca stats.consecutiveDays (o app cuida
 *  da sequência de login no próprio reset dele). */
function lazyDailyReset(fresh, today) {
  if (fresh.lastMissionReset === today) {
    return { dailyMissions: { ...(fresh.dailyMissions || {}) }, lastMissionReset: today, reset: false };
  }
  return { dailyMissions: emptyDailyMissions(), lastMissionReset: today, reset: true };
}

// Espelha XpService.xpRequiredForLevel: round(35 * (n-1)^2.15), nível 30 no máximo.
export const LEVEL_THRESHOLDS = [
  0, 35, 155, 371, 689, 1114, 1649, 2296, 3060, 3942, 4944, 6068, 7317, 8691, 10192,
  11821, 13581, 15472, 17495, 19651, 21942, 24369, 26933, 29633, 32473, 35452, 38571,
  41831, 45233, 48778,
];

export function levelFromXp(xp) {
  let level = 1;
  for (let i = 0; i < LEVEL_THRESHOLDS.length; i++) {
    if (xp >= LEVEL_THRESHOLDS[i]) level = i + 1;
  }
  return level;
}

// ── Datas (yyyy-MM-dd) ─────────────────────────────────────────────

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Quantos dias tem o mês `month` (1-12) do ano `year` (calendário real). */
export function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Valida 'yyyy-MM-dd' e data real; devolve { y, m, d, key, ms } (ms = UTC) ou null. */
export function parseDateKey(value) {
  if (typeof value !== 'string' || !DATE_RE.test(value)) return null;
  const [y, m, d] = value.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return { y, m, d, key: value, ms: dt.getTime() };
}

function requireDate(value, name) {
  const parsed = parseDateKey(value);
  if (!parsed) throw new HttpError(400, 'invalid_request', `Campo inválido: ${name}`);
  return parsed;
}

function dateKeyOf(y, m, d) {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** "Hoje" do servidor, derivado de now() em UTC. */
function serverToday(now) {
  return parseDateKey(new Date(now()).toISOString().slice(0, 10));
}

/** |data do cliente − hoje (UTC do servidor)| em dias; válido se ≤ 1 (mesma tolerância das rules). */
function withinClockTolerance(client, today) {
  return Math.abs(Math.round((client.ms - today.ms) / 86_400_000)) <= 1;
}

// ── Marcos de check-in (espelha lib/config/checkin_rewards_config.dart) ──

export const CHECKIN_MILESTONES = [
  { streak: 3, bonusXp: 15, id: 'checkin_faisca', name: 'Faísca' },
  { streak: 5, bonusXp: 25, id: 'checkin_brasa_viva', name: 'Brasa Viva' },
  { streak: 7, bonusXp: 40, id: 'checkin_anel_de_fogo', name: 'Anel de Fogo' },
  { streak: 10, bonusXp: 60, id: 'checkin_chama_dupla', name: 'Chama Dupla' },
  { streak: 14, bonusXp: 90, id: 'checkin_coroa_ignea', name: 'Coroa Ígnea' },
  { streak: 18, bonusXp: 130, id: 'checkin_eclipse', name: 'Eclipse' },
  { streak: 24, bonusXp: 200, id: 'checkin_fenix_de_cinzas', name: 'Fênix de Cinzas' },
];

export const CHECKIN_MONTH_COMPLETE_ACHIEVEMENT = 'checkin_month_complete';

/** Marco exato da sequência `streak` no mês (year/month); o último marco é o último dia do mês. */
export function checkinMilestoneForStreak(streak, year, month) {
  const lastDay = daysInMonth(year, month);
  if (streak === lastDay) return { streak: lastDay, bonusXp: 350, id: 'checkin_sol_do_horizonte', name: 'Sol do Horizonte' };
  return CHECKIN_MILESTONES.find((m) => m.streak === streak) || null;
}

export function checkinBonusForStreak(streak, year, month) {
  return checkinMilestoneForStreak(streak, year, month)?.bonusXp ?? 0;
}

// ── Sequência de check-in (porte de CheckinService.computeStreaks) ──
//
// Sequência mensal — nunca atravessa a virada de mês. 'done' e
// 'recovered' contam igual. A sequência atual só vale se o último dia
// coberto for hoje ou ontem (e ontem ainda pertencer ao mesmo mês de
// hoje); o recorde é o maior trecho consecutivo dentro de um único mês.

export function computeCheckinStreaks(statusByDateKey, today) {
  const dates = [];
  let recoveredDays = 0;
  for (const [key, status] of Object.entries(statusByDateKey)) {
    const parsed = parseDateKey(key);
    if (!parsed) continue;
    dates.push(parsed);
    if (status === 'recovered') recoveredDays++;
  }
  if (dates.length === 0) {
    return { current: 0, longest: 0, lastDate: null, firstDate: null, totalDays: 0, recoveredDays: 0 };
  }
  dates.sort((a, b) => a.ms - b.ms);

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
  const yesterdayParts = { y: yday.getUTCFullYear(), m: yday.getUTCMonth() + 1, d: yday.getUTCDate() };
  const lastIsValidAnchor =
    sameDay(last, today) ||
    (sameDay(last, yesterdayParts) && last.y === today.y && last.m === today.m);
  let current = 0;
  if (lastIsValidAnchor) {
    current = 1;
    for (let i = dates.length - 1; i > 0; i--) {
      if (isSameMonthNextDay(dates[i - 1], dates[i])) current++;
      else break;
    }
  }

  return {
    current,
    longest,
    lastDate: last.key,
    firstDate: dates[0].key,
    totalDays: dates.length,
    recoveredDays,
  };
}

// ── Multiplicadores (só leitura/compartilhamento/comentário) ───────

function toDate(value) {
  if (value instanceof Date) return value;
  if (typeof value === 'string' || typeof value === 'number') {
    const dt = new Date(value);
    return Number.isNaN(dt.getTime()) ? null : dt;
  }
  if (value && typeof value === 'object') {
    if (typeof value.seconds === 'number') return new Date(value.seconds * 1000);
    if (typeof value._seconds === 'number') return new Date(value._seconds * 1000);
    if (typeof value.toDate === 'function') {
      try {
        return value.toDate();
      } catch {
        return null;
      }
    }
  }
  return null;
}

/** Tier Premium de users_xp/{uid} (espelha premium_config.dart): expirado volta a 1x. */
function premiumMultiplier(user, nowMs) {
  const tier = user.premiumTier === 'pro' ? 2 : user.premiumTier === 'ultra' ? 8 : 1;
  if (tier === 1) return 1;
  const expiresAt = toDate(user.premiumExpiresAt);
  if (expiresAt && nowMs > expiresAt.getTime()) return 1;
  return tier;
}

/** Multiplicador do evento de XP em app_config/global (espelha xp_event_service.dart). */
async function eventMultiplier(fs, nowMs) {
  try {
    const config = await fs.get('app_config/global');
    if (!config || config.xpEventEnabled !== true) return 1;
    const raw = Number(config.xpEventMultiplier);
    const multiplier = Number.isFinite(raw) ? Math.min(3, Math.max(2, Math.trunc(raw))) : 2;
    const startsAt = toDate(config.xpEventStartsAt);
    const endsAt = toDate(config.xpEventEndsAt);
    if (startsAt && nowMs < startsAt.getTime()) return 1;
    if (endsAt && nowMs >= endsAt.getTime()) return 1;
    return multiplier;
  } catch {
    // Falha de leitura: segue sem evento (1x), como o app faz.
    return 1;
  }
}

/** XP final de leitura/compartilhamento/comentário: base × tier Premium × evento. */
async function multipliedXp(fs, user, baseXp, nowMs) {
  return baseXp * premiumMultiplier(user, nowMs) * (await eventMultiplier(fs, nowMs));
}

// ── Escrita de XP + contadores (sem arrayUnion/increment no REST) ──
//
// O cliente REST não tem arrayUnion/increment: os arrays são lidos no
// documento dentro da transação e os mapas `stats` e `dailyMissions`
// são escritos completos de volta (campos top-level, sem chaves com ponto).

function withCounters(user, { countField, idsField, id, missionField }) {
  const stats = { ...(user.stats || {}) };
  stats[countField] = (Number(stats[countField]) || 0) + 1;
  if (idsField) {
    const ids = Array.isArray(stats[idsField]) ? [...stats[idsField]] : [];
    if (id && !ids.includes(id)) ids.push(id);
    stats[idsField] = ids;
  }
  const dailyMissions = { ...(user.dailyMissions || {}) };
  dailyMissions[missionField] = (Number(dailyMissions[missionField]) || 0) + 1;
  return { stats, dailyMissions };
}

/** Contadores de uma ação (read/share/comment) com o reset diário
 *  preguiçoso aplicado ANTES do incremento, na mesma transação.
 *  Sem isso o reset — feito depois pelo app ou por outro endpoint —
 *  apagaria o contador do dia (a missão "ler a matéria" nunca
 *  completava). Devolve { stats, dailyMissions, lastMissionReset }. */
function withCountersAndReset(fresh, today, countersArgs) {
  const { dailyMissions, lastMissionReset } = lazyDailyReset(fresh, today);
  const counters = withCounters({ ...fresh, dailyMissions }, countersArgs);
  return { ...counters, lastMissionReset };
}

function xpUpdate(user, newXp, nowMs, extra = {}) {
  const data = { totalXp: newXp, lastActivity: new Date(nowMs), ...extra };
  // Com "override de nível" do admin ativo o nível não acompanha o XP.
  if (user.adminOverrideActive !== true) data.level = levelFromXp(newXp);
  return { type: 'update', path: `users_xp/${user.id}`, data, mustExist: true };
}

export function createXpHandlers({ fs, now = () => Date.now() }) {
  /** Post publicado em `noticias` ou 404. */
  async function requirePublishedPost(postId) {
    const post = await fs.get(`noticias/${postId}`);
    if (!post || post.status !== 'publicado') throw new HttpError(404, 'not_found', 'Matéria não encontrada.');
    return post;
  }

  /** Doc users_xp do usuário ou null (nunca cria o doc). */
  async function getUser(uid) {
    return fs.get(`users_xp/${uid}`);
  }

  /** Nível que o doc passa a ter com `newXp` (override do admin congela o nível). */
  function levelAfter(fresh, newXp) {
    return fresh.adminOverrideActive === true ? Math.max(1, Number(fresh.level) || 1) : levelFromXp(newXp);
  }

  /** Soma `xp` ao usuário dentro de uma transação com a trava `ledgerId`. */
  async function creditWithLedger({ user, ledgerId, ledgerKind, ledgerData, xp, buildExtra }) {
    const userPath = `users_xp/${user.id}`;
    const ledgerPath = `xp_ledger/${ledgerId}`;
    let userMissing = false;
    try {
      const result = await fs.runTransaction([userPath, ledgerPath], (docs) => {
        const fresh = docs[userPath];
        if (!fresh) {
          userMissing = true;
          return null;
        }
        // Ledger já existe: nada a escrever (segunda chamada não paga).
        if (docs[ledgerPath]) return null;
        const newXp = (Number(fresh.totalXp) || 0) + xp;
        return [
          xpUpdate(fresh, newXp, now(), buildExtra ? buildExtra(fresh) : {}),
          { type: 'create', path: ledgerPath, data: { kind: ledgerKind, uid: user.id, xp, createdAt: new Date(now()), ...ledgerData } },
        ];
      });
      if (!result.committed) {
        return { ok: true, credited: false, reason: userMissing ? 'user_missing' : 'already_credited' };
      }
      return { ok: true, credited: true, xp };
    } catch (e) {
      if (e instanceof HttpError && e.status === 409) {
        return { ok: true, credited: false, reason: 'already_credited' };
      }
      throw e;
    }
  }

  /** Check-ins do mês de `date` como mapa dateKey → status. */
  async function monthCheckins(uid, date) {
    const prefix = `${date.y}-${String(date.m).padStart(2, '0')}`;
    const docs = await fs.list(`users_xp/${uid}/checkins`);
    const statuses = {};
    for (const doc of docs) {
      if (typeof doc.id !== 'string' || !doc.id.startsWith(prefix)) continue;
      if (!parseDateKey(doc.id)) continue;
      statuses[doc.id] = typeof doc.status === 'string' ? doc.status : 'done';
    }
    return statuses;
  }

  return {
    /** Body: { postId, commentId, replyId? } — commentId é SEMPRE o comentário-raiz. */
    async like(caller, body) {
      const postId = requireDocId(body.postId, 'postId');
      const commentId = requireDocId(body.commentId, 'commentId');
      const replyId = body.replyId ? requireDocId(body.replyId, 'replyId') : null;

      const targetPath = replyId
        ? `comments/${postId}/postComments/${commentId}/replies/${replyId}`
        : `comments/${postId}/postComments/${commentId}`;

      const target = await fs.get(targetPath);
      if (!target) throw new HttpError(404, 'not_found', 'Comentário não encontrado.');
      const authorUid = String(target.userId ?? '');
      if (!authorUid) throw new HttpError(404, 'not_found', 'Autor não encontrado.');
      if (authorUid === caller.uid) return { ok: true, credited: false, reason: 'self' };

      const like = await fs.get(`${targetPath}/likes/${caller.uid}`);
      if (!like) throw new HttpError(403, 'like_not_found', 'Curtida não encontrada.');

      const ledgerId = await sha256Hex(`likexp|${postId}|${commentId}|${replyId ?? '-'}|${caller.uid}`);
      const authorPath = `users_xp/${authorUid}`;

      try {
        const result = await fs.runTransaction([authorPath], (docs) => {
          const author = docs[authorPath];
          if (!author) return null;
          const newXp = (Number(author.totalXp) || 0) + COMMENT_LIKE_XP;
          const data = { totalXp: newXp };
          // Com "override de nível" do admin ativo o nível não acompanha o XP.
          if (author.adminOverrideActive !== true) data.level = levelFromXp(newXp);
          return [
            { type: 'update', path: authorPath, data, mustExist: true },
            {
              type: 'create',
              path: `xp_ledger/${ledgerId}`,
              data: { kind: 'comment_like', authorUid, likerUid: caller.uid, xp: COMMENT_LIKE_XP, createdAt: new Date(now()) },
            },
          ];
        });
        return result.committed
          ? { ok: true, credited: true, xp: COMMENT_LIKE_XP }
          : { ok: true, credited: false, reason: 'author_missing' };
      } catch (e) {
        if (e instanceof HttpError && e.status === 409) {
          return { ok: true, credited: false, reason: 'already_credited' };
        }
        throw e;
      }
    },

    /** Body: { postId } — leitura de matéria, 1× por post. */
    async read(caller, body) {
      const postId = requireDocId(body.postId, 'postId');
      await requirePublishedPost(postId);
      const user = await getUser(caller.uid);
      if (!user) return { ok: true, credited: false, reason: 'user_missing' };
      const xp = await multipliedXp(fs, user, READ_XP, now());
      const ledgerId = await sha256Hex(`readxp|${postId}|${caller.uid}`);
      return creditWithLedger({
        user,
        ledgerId,
        ledgerKind: 'article_read',
        ledgerData: { postId },
        xp,
        buildExtra: (fresh) => withCountersAndReset(fresh, fortalezaParts(now()).dateKey, { countField: 'articlesRead', idsField: 'articlesReadIds', id: postId, missionField: 'articlesRead' }),
      });
    },

    /** Body: { postId } — compartilhamento, 1× por post para o XP. */
    async share(caller, body) {
      const postId = requireDocId(body.postId, 'postId');
      await requirePublishedPost(postId);
      const user = await getUser(caller.uid);
      if (!user) return { ok: true, credited: false, reason: 'user_missing' };
      const xp = await multipliedXp(fs, user, SHARE_XP, now());
      const ledgerId = await sha256Hex(`sharexp|${postId}|${caller.uid}`);

      const userPath = `users_xp/${user.id}`;
      const ledgerPath = `xp_ledger/${ledgerId}`;
      const sharesPath = `post_shares/${postId}`;
      const sharerPath = `post_shares/${postId}/sharers/${caller.uid}`;
      const nowMs = now();
      let userMissing = false;
      let inCooldown = false;
      let paid = false;
      try {
        const result = await fs.runTransaction([userPath, ledgerPath, sharesPath, sharerPath], (docs) => {
          const fresh = docs[userPath];
          if (!fresh) {
            userMissing = true;
            return null;
          }
          const writes = [];
          const alreadyPaid = !!docs[ledgerPath];
          paid = !alreadyPaid;
          if (!alreadyPaid) {
            const newXp = (Number(fresh.totalXp) || 0) + xp;
            writes.push(
              xpUpdate(fresh, newXp, nowMs, withCountersAndReset(fresh, fortalezaParts(nowMs).dateKey, { countField: 'articlesShared', idsField: 'articlesSharedIds', id: postId, missionField: 'articlesShared' })),
              { type: 'create', path: ledgerPath, data: { kind: 'article_share', uid: caller.uid, postId, xp, createdAt: new Date(nowMs) } },
            );
          }
          // Mesmo com o XP já pago, o compartilhamento AINDA é contado
          // no post — desde que respeite o limite de 1 a cada 30 s por
          // usuário e post (mesma regra do app).
          const lastSharedAt = toDate(docs[sharerPath]?.lastSharedAt);
          inCooldown = !!lastSharedAt && nowMs - lastSharedAt.getTime() < SHARE_COOLDOWN_MS;
          if (!inCooldown) {
            const shares = docs[sharesPath];
            writes.push(
              { type: 'update', path: sharesPath, data: { postId, totalShares: (Number(shares?.totalShares) || 0) + 1, lastSharedAt: new Date(nowMs) } },
              { type: 'update', path: sharerPath, data: { userId: caller.uid, lastSharedAt: new Date(nowMs) } },
            );
          }
          return writes.length ? writes : null;
        });
        if (!result.committed) {
          if (userMissing) return { ok: true, credited: false, reason: 'user_missing' };
          return { ok: true, credited: false, reason: inCooldown ? 'cooldown' : 'already_credited' };
        }
        // committed:true com ledger já existente = só contou o share no post.
        return paid
          ? { ok: true, credited: true, xp }
          : { ok: true, credited: false, reason: 'already_credited' };
      } catch (e) {
        if (e instanceof HttpError && e.status === 409) {
          return { ok: true, credited: false, reason: 'already_credited' };
        }
        throw e;
      }
    },

    /** Body: { postId, commentId, replyId? } — XP de quem publicou o comentário. */
    async comment(caller, body) {
      const postId = requireDocId(body.postId, 'postId');
      const commentId = requireDocId(body.commentId, 'commentId');
      const replyId = body.replyId ? requireDocId(body.replyId, 'replyId') : null;

      const targetPath = replyId
        ? `comments/${postId}/postComments/${commentId}/replies/${replyId}`
        : `comments/${postId}/postComments/${commentId}`;
      const target = await fs.get(targetPath);
      if (!target) throw new HttpError(404, 'not_found', 'Comentário não encontrado.');
      if (String(target.userId ?? '') !== caller.uid) {
        throw new HttpError(403, 'not_author', 'Só o autor do comentário ganha XP por ele.');
      }
      const user = await getUser(caller.uid);
      if (!user) return { ok: true, credited: false, reason: 'user_missing' };
      const xp = await multipliedXp(fs, user, COMMENT_XP, now());
      const ledgerId = await sha256Hex(`commentxp|${postId}|${commentId}|${replyId ?? '-'}|${caller.uid}`);
      return creditWithLedger({
        user,
        ledgerId,
        ledgerKind: 'comment',
        ledgerData: { postId, commentId, replyId: replyId ?? null },
        xp,
        buildExtra: (fresh) => withCountersAndReset(fresh, fortalezaParts(now()).dateKey, { countField: 'commentsPosted', idsField: null, id: null, missionField: 'commentsPosted' }),
      });
    },

    /** Body: { date } — date = 'yyyy-MM-dd' do dia local do cliente. */
    async checkin(caller, body) {
      const date = requireDate(body.date, 'date');
      const today = serverToday(now);
      if (!withinClockTolerance(date, today)) {
        return { ok: true, credited: false, reason: 'clock_invalid' };
      }
      const user = await getUser(caller.uid);
      if (!user) return { ok: true, credited: false, reason: 'user_missing' };

      const statuses = await monthCheckins(caller.uid, date);
      if (statuses[date.key]) return { ok: true, credited: false, reason: 'already_done' };
      const withToday = { ...statuses, [date.key]: 'done' };
      const calc = computeCheckinStreaks(withToday, date);
      const newStreak = calc.current;
      const bonusXp = checkinBonusForStreak(newStreak, date.y, date.m);
      const totalXp = CHECKIN_BASE_XP + bonusXp;
      const milestone = checkinMilestoneForStreak(newStreak, date.y, date.m);
      const longestBefore = Number(user.longestCheckinStreak) || 0;
      const monthComplete = newStreak === daysInMonth(date.y, date.m);
      const alreadyUnlocked =
        !!milestone &&
        (milestone.id === 'checkin_sol_do_horizonte'
          ? (Array.isArray(user.achievements) && user.achievements.includes(CHECKIN_MONTH_COMPLETE_ACHIEVEMENT)) || longestBefore >= 31
          : longestBefore >= milestone.streak);
      const reward = milestone && !alreadyUnlocked ? { id: milestone.id, name: milestone.name } : null;

      const userPath = `users_xp/${caller.uid}`;
      const checkinPath = `users_xp/${caller.uid}/checkins/${date.key}`;
      const ledgerId = await sha256Hex(`checkinexp|${caller.uid}|${date.key}`);
      const ledgerPath = `xp_ledger/${ledgerId}`;
      const nowMs = now();
      try {
        const result = await fs.runTransaction([userPath, checkinPath, ledgerPath], (docs) => {
          const fresh = docs[userPath];
          if (!fresh) return null;
          // Já fez hoje (o doc do dia existe): nada a escrever.
          if (docs[checkinPath]) return null;
          const newTotalXp = (Number(fresh.totalXp) || 0) + totalXp;
          const achievements = Array.isArray(fresh.achievements) ? [...fresh.achievements] : [];
          if (monthComplete && !achievements.includes(CHECKIN_MONTH_COMPLETE_ACHIEVEMENT)) {
            achievements.push(CHECKIN_MONTH_COMPLETE_ACHIEVEMENT);
          }
          const lastCheckinDate = fresh.lastCheckinDate;
          // O check-in também é uma escrita em users_xp: aplica o reset
          // diário preguiçoso para não deixar contadores de ontem vivos
          // (mesmo defeito das missões de leitura/compartilhar/comentar).
          const { dailyMissions, lastMissionReset } = lazyDailyReset(fresh, fortalezaParts(nowMs).dateKey);
          const update = {
            totalXp: newTotalXp,
            lastActivity: new Date(nowMs),
            dailyMissions,
            lastMissionReset,
            checkinStreak: newStreak,
            longestCheckinStreak: Math.max(Number(fresh.longestCheckinStreak) || 0, calc.longest, newStreak),
            lastCheckinDate: !lastCheckinDate || date.key >= lastCheckinDate ? date.key : lastCheckinDate,
            achievements,
          };
          if (fresh.adminOverrideActive !== true) update.level = levelFromXp(newTotalXp);
          if (!fresh.checkinFirstDate) update.checkinFirstDate = date.key;
          return [
            { type: 'update', path: userPath, data: update, mustExist: true },
            { type: 'create', path: checkinPath, data: { status: 'done', xpAwarded: totalXp, timestamp: new Date(nowMs) } },
            { type: 'create', path: ledgerPath, data: { kind: 'checkin', uid: caller.uid, date: date.key, xp: totalXp, createdAt: new Date(nowMs) } },
          ];
        });
        if (!result.committed) return { ok: true, credited: false, reason: 'already_done' };
        return { ok: true, credited: true, xp: totalXp, baseXp: CHECKIN_BASE_XP, bonusXp, streak: newStreak, reward };
      } catch (e) {
        if (e instanceof HttpError && e.status === 409) {
          return { ok: true, credited: false, reason: 'already_done' };
        }
        throw e;
      }
    },

    /** Body: { date, today } — recupera um dia perdido do mês corrente. */
    async recover(caller, body) {
      const date = requireDate(body.date, 'date');
      const today = requireDate(body.today, 'today');
      const server = serverToday(now);
      if (!withinClockTolerance(today, server)) {
        return { ok: true, credited: false, reason: 'clock_invalid' };
      }
      // Dia passado, do mesmo mês/ano de hoje — nunca hoje, futuro ou mês anterior.
      if (!(date.ms < today.ms && date.y === today.y && date.m === today.m)) {
        return { ok: true, credited: false, reason: 'invalid_day' };
      }
      const user = await getUser(caller.uid);
      if (!user) return { ok: true, credited: false, reason: 'user_missing' };

      const statuses = await monthCheckins(caller.uid, today);
      if (statuses[date.key]) return { ok: true, credited: false, reason: 'already_done' };
      const withRecovered = { ...statuses, [date.key]: 'recovered' };
      const calc = computeCheckinStreaks(withRecovered, today);
      const coveredThisMonth = Object.keys(withRecovered).length;
      const monthComplete = coveredThisMonth === daysInMonth(today.y, today.m);

      const userPath = `users_xp/${caller.uid}`;
      const checkinPath = `users_xp/${caller.uid}/checkins/${date.key}`;
      const ledgerId = await sha256Hex(`checkinrecxp|${caller.uid}|${date.key}`);
      const ledgerPath = `xp_ledger/${ledgerId}`;
      const nowMs = now();
      try {
        const result = await fs.runTransaction([userPath, checkinPath, ledgerPath], (docs) => {
          const fresh = docs[userPath];
          if (!fresh) return null;
          if (docs[checkinPath]) return null;
          const newTotalXp = (Number(fresh.totalXp) || 0) + CHECKIN_BASE_XP;
          const achievements = Array.isArray(fresh.achievements) ? [...fresh.achievements] : [];
          if (monthComplete && !achievements.includes(CHECKIN_MONTH_COMPLETE_ACHIEVEMENT)) {
            achievements.push(CHECKIN_MONTH_COMPLETE_ACHIEVEMENT);
          }
          const lastCheckinDate = fresh.lastCheckinDate;
          const firstCheckinDate = fresh.checkinFirstDate;
          // Mesmo reset diário preguiçoso do check-in (ver acima).
          const { dailyMissions, lastMissionReset } = lazyDailyReset(fresh, fortalezaParts(nowMs).dateKey);
          const update = {
            totalXp: newTotalXp,
            lastActivity: new Date(nowMs),
            dailyMissions,
            lastMissionReset,
            checkinStreak: calc.current,
            longestCheckinStreak: Math.max(Number(fresh.longestCheckinStreak) || 0, calc.longest),
            // lastCheckinDate só avança; checkinFirstDate só recua.
            lastCheckinDate: !lastCheckinDate || date.key > lastCheckinDate ? date.key : lastCheckinDate,
            achievements,
          };
          if (fresh.adminOverrideActive !== true) update.level = levelFromXp(newTotalXp);
          if (!firstCheckinDate || date.key < firstCheckinDate) update.checkinFirstDate = date.key;
          return [
            { type: 'update', path: userPath, data: update, mustExist: true },
            { type: 'create', path: checkinPath, data: { status: 'recovered', xpAwarded: CHECKIN_BASE_XP, timestamp: new Date(nowMs) } },
            { type: 'create', path: ledgerPath, data: { kind: 'checkin_recover', uid: caller.uid, date: date.key, xp: CHECKIN_BASE_XP, createdAt: new Date(nowMs) } },
          ];
        });
        if (!result.committed) return { ok: true, credited: false, reason: 'already_done' };
        return { ok: true, credited: true, xp: CHECKIN_BASE_XP, streak: calc.current };
      } catch (e) {
        if (e instanceof HttpError && e.status === 409) {
          return { ok: true, credited: false, reason: 'already_done' };
        }
        throw e;
      }
    },

    /** Body: {} — heartbeat de tempo online do portal. O servidor mede o
     *  tempo pelo PRÓPRIO relógio (nunca confia em quantidade enviada):
     *  elapsed = agora − onlineSync.lastAtMs; desconta os segundos que o
     *  APP creditou no intervalo (totalSecondsOnline − lastTotalSeconds),
     *  então app e portal abertos juntos não ganham o mesmo minuto 2×.
     *  2 XP por minuto completo, sem multiplicador, teto de 10 min por
     *  batimento. A primeira chamada só ancora o relógio (crédito 0).
     *  minutes==0 ainda atualiza onlineSync, sem criar ledger. Nunca
     *  cria users_xp (user_missing, mesmo padrão de read). */
    async online(caller, body) {
      const user = await getUser(caller.uid);
      if (!user) {
        return { ok: true, credited: false, reason: 'user_missing', xp: 0, minutes: 0, totalXp: 0, level: 1, totalSecondsOnline: 0 };
      }
      const nowMs = now();
      const { dateKey: today, hour, minute } = fortalezaParts(nowMs);
      const userPath = `users_xp/${caller.uid}`;
      // Trava por minuto de parede (Fortaleza): batimento duplicado no
      // mesmo minuto não paga 2×.
      const ledgerId = await sha256Hex(`onlinexp|${caller.uid}|${today}|${hour}:${minute}`);
      const ledgerPath = `xp_ledger/${ledgerId}`;
      let userMissing = false;
      let outcome = null;
      try {
        const result = await fs.runTransaction([userPath, ledgerPath], (docs) => {
          const fresh = docs[userPath];
          if (!fresh) {
            userMissing = true;
            return null;
          }
          const prevTotal = Number(fresh.totalSecondsOnline) || 0;
          const prevXp = Number(fresh.totalXp) || 0;
          const { dailyMissions, lastMissionReset } = lazyDailyReset(fresh, today);
          const sync = fresh.onlineSync && typeof fresh.onlineSync === 'object' ? fresh.onlineSync : null;
          let minutes = 0;
          let initialized = false;
          if (sync && typeof sync.lastAtMs === 'number' && typeof sync.lastTotalSeconds === 'number') {
            const elapsedSec = Math.max(0, Math.floor((nowMs - sync.lastAtMs) / 1000));
            const appCreditedSec = Math.max(0, prevTotal - sync.lastTotalSeconds);
            minutes = Math.min(
              ONLINE_MAX_MINUTES_PER_HEARTBEAT,
              Math.floor(Math.max(0, elapsedSec - appCreditedSec) / 60),
            );
          } else {
            initialized = true; // primeira chamada: só ancora o relógio
          }
          // Ledger já existe neste minuto (batimento concorrente): os
          // minutos já foram pagos pelo outro — não credita de novo.
          const duplicate = minutes > 0 && !!docs[ledgerPath];
          const creditMinutes = duplicate ? 0 : minutes;
          const xp = creditMinutes * ONLINE_XP_PER_MINUTE;
          const newXp = prevXp + xp;
          const newTotal = prevTotal + creditMinutes * 60;
          if (creditMinutes > 0) {
            dailyMissions.minutesOnline = (Number(dailyMissions.minutesOnline) || 0) + creditMinutes;
          }
          const newSync = { lastAtMs: nowMs, lastTotalSeconds: newTotal };
          outcome = {
            credited: creditMinutes > 0,
            ...(creditMinutes > 0
              ? {}
              : { reason: duplicate ? 'already_credited' : initialized ? 'initialized' : 'no_time' }),
            xp,
            minutes: creditMinutes,
            totalXp: newXp,
            level: levelAfter(fresh, newXp),
            totalSecondsOnline: newTotal,
          };
          const writes = [xpUpdate(fresh, newXp, nowMs, { totalSecondsOnline: newTotal, dailyMissions, lastMissionReset, onlineSync: newSync })];
          if (creditMinutes > 0) {
            writes.push({
              type: 'create',
              path: ledgerPath,
              data: { kind: 'online', uid: caller.uid, date: today, minutes: creditMinutes, xp, createdAt: new Date(nowMs) },
            });
          }
          return writes;
        });
        if (!result.committed) {
          if (userMissing) {
            return { ok: true, credited: false, reason: 'user_missing', xp: 0, minutes: 0, totalXp: 0, level: 1, totalSecondsOnline: 0 };
          }
          return { ok: true, ...outcome };
        }
        return { ok: true, ...outcome };
      } catch (e) {
        if (e instanceof HttpError && e.status === 409) {
          // Corrida na criação do ledger: o outro batimento ganhou.
          return {
            ok: true, credited: false, reason: 'already_credited', xp: 0, minutes: 0,
            totalXp: Number(user.totalXp) || 0, level: levelAfter(user, Number(user.totalXp) || 0),
            totalSecondsOnline: Number(user.totalSecondsOnline) || 0,
          };
        }
        throw e;
      }
    },

    /** Body: { mission } — resgata a recompensa de uma missão diária.
     *  mission ∈ articles | comments | shares | minutes (alvo 2/1/1/1,
     *  +25/+40/+15/+20 XP, sem multiplicador). O reset diário preguiçoso
     *  roda na mesma transação, antes de avaliar o progresso — e persiste
     *  mesmo quando o resgate é negado. A chave em rewardsCollected é a
     *  mesma do app ('time' para minutos): o app resgata sozinho e
     *  confere a mesma chave, então um resgate no app bloqueia o do
     *  portal (already_claimed) e vice-versa. */
    async claim(caller, body) {
      const mission = body?.mission;
      const def = typeof mission === 'string' && Object.prototype.hasOwnProperty.call(MISSION_DEFS, mission)
        ? MISSION_DEFS[mission]
        : null;
      if (!def) throw new HttpError(400, 'invalid_mission', 'Missão inválida.');
      const user = await getUser(caller.uid);
      if (!user) return { ok: true, credited: false, reason: 'user_missing' };
      const nowMs = now();
      const today = fortalezaParts(nowMs).dateKey;
      const userPath = `users_xp/${caller.uid}`;
      const ledgerId = await sha256Hex(`missionxp|${caller.uid}|${today}|${def.rewardKey}`);
      const ledgerPath = `xp_ledger/${ledgerId}`;
      let userMissing = false;
      let outcome = null;
      try {
        const result = await fs.runTransaction([userPath, ledgerPath], (docs) => {
          const fresh = docs[userPath];
          if (!fresh) {
            userMissing = true;
            return null;
          }
          const prevXp = Number(fresh.totalXp) || 0;
          const { dailyMissions, lastMissionReset, reset } = lazyDailyReset(fresh, today);
          const collected = Array.isArray(dailyMissions.rewardsCollected) ? [...dailyMissions.rewardsCollected] : [];
          const progress = Math.min(def.target, Math.max(0, Math.trunc(Number(dailyMissions[def.key]) || 0)));
          // O reset do dia precisa persistir mesmo com o resgate negado.
          const persistReset = () => [xpUpdate(fresh, prevXp, nowMs, { dailyMissions, lastMissionReset })];
          if (progress < def.target) {
            outcome = { credited: false, reason: 'not_completed' };
            return reset ? persistReset() : null;
          }
          if (collected.includes(def.rewardKey)) {
            outcome = { credited: false, reason: 'already_claimed' };
            return reset ? persistReset() : null;
          }
          if (docs[ledgerPath]) {
            outcome = { credited: false, reason: 'already_credited' };
            return reset ? persistReset() : null;
          }
          collected.push(def.rewardKey);
          dailyMissions.rewardsCollected = collected;
          const newXp = prevXp + def.xp;
          outcome = { credited: true, xp: def.xp, mission, totalXp: newXp, level: levelAfter(fresh, newXp) };
          return [
            xpUpdate(fresh, newXp, nowMs, { dailyMissions, lastMissionReset }),
            {
              type: 'create',
              path: ledgerPath,
              data: { kind: 'mission', uid: caller.uid, mission, rewardKey: def.rewardKey, date: today, xp: def.xp, createdAt: new Date(nowMs) },
            },
          ];
        });
        if (!result.committed) {
          if (userMissing) return { ok: true, credited: false, reason: 'user_missing' };
          return { ok: true, ...outcome };
        }
        return { ok: true, ...outcome };
      } catch (e) {
        if (e instanceof HttpError && e.status === 409) {
          return { ok: true, credited: false, reason: 'already_claimed' };
        }
        throw e;
      }
    },
  };
}
