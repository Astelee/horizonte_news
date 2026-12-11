// Comentários do portal — espelha lib/widgets/comments_section.dart.
//
// Reutiliza a estrutura de dados EXISTENTE do app, sem coleção paralela:
//   comments/{postId}/postComments/{id}  (+ replies/{id} + likes/{uid})
//   notifications/{reply_…|like_…}       (respostas/curtidas, Etapa 5 lê)
//   comment_reports/{report_…}           (denúncias — o app não tem fluxo
//                                        de denúncia; ver firestore.rules)
// As regras em firestore.rules já cobrem tudo: criação com campos exatos,
// identidade (nível/conquistas do autor), cooldown de 10 s
// (users_xp.lastCommentAt no MESMO batch), curtida/resposta com o contador
// no mesmo batch/transação, edição só do autor, exclusão autor/admin.
// Nada aqui escreve XP, nível ou conquistas: o XP vai pelos endpoints
// /v1/xp/comment e /v1/xp/like (xp.js) e o push por /v1/notify/comment.
//
// Adaptações documentadas em relação ao app:
//  - A barra de entrada do app é fixa no rodapé da tela; no portal (página
//    web com rolagem própria) o compositor fica em fluxo, no topo da seção.
//  - O app abre 1 listener de users_xp por autor; o portal faz o mesmo,
//    com cache compartilhado entre os tiles (authorCache).
//  - O app carrega as respostas de cada comentário ao montar o tile; o
//    portal só assina as respostas quando o usuário expande a thread.
import { esc } from './render.js';
import * as F from './firebase.js';
import { fetchAppConfig } from './api.js';
import { awardComment, awardLike, postWorker } from './xp.js';
import { avatarHtml } from './auth-ui.js';
import { activateAuras } from './aura.js';
import { parseNameStyle, styledNameHtml, paintNameCanvases, stopNameCanvases } from './name-style.js';
import { petInlineHtml, subscriberBadgeHtml, activePremiumTier } from './ranking.js';
import { paintPetCanvases } from './pets.js';
import { paintPremiumAvatarCanvases, startPremiumAvatarAnim, activePremiumAvatarFor } from './premium-avatars.js';
import { startAvatarPhotoCycles } from './avatar-cycle.js';
import { ACHIEVEMENTS } from './profile-sections.js';
import { levelTitle, rarityLabel, clampLevel } from './levels.js';
import { ageOn } from './user-model.js';

// Chave do avatar Premium vigente de um doc users_xp (equipada +
// assinatura ativa + tier suficiente). No tile do comentário usa-se o
// doc AO VIVO do autor (state.authors / `live`), não a chave gravada
// na publicação — a assinatura pode ter expirado depois de comentar.
const pavKey = (d) => activePremiumAvatarFor({ equippedKey: d?.equippedPremiumAvatarId, xp: d })?.key || null;

export const COMMENT_COOLDOWN_MS = 10000; // igual às regras (10 s entre envios)
export const COMMENT_LIST_LIMIT = 50;      // igual ao app (limit 50 na lista)
export const COMMENT_TEXT_LIMIT = 1500;    // "ver mais" acima disso (igual ao app)
export const COMMENT_MAX_LENGTH = 10000;   // igual às regras (text 1..10000)
export const COMMENT_PREVIEW_CHARS = 120;  // prévia da notificação (igual ao app)
export const SEND_TIMEOUT_MS = 15000;      // envio nunca trava a UI para sempre
export const COMMENT_STALE_MS = 60000;     // sem snapshot há 60 s = listener travado
export const COMMENT_RESUBSCRIBE_DELAYS = [2000, 5000, 15000]; // backoff 2s → 5s → 15s

/** Promise que rejeita com { code: 'timeout' } se `p` não resolver em `ms`.
 *  O Firestore não tem timeout interno em batch.commit()/getDoc — sem isso
 *  o botão fica em "Enviando…" para sempre quando a conexão emperra
 *  (a escrita vai para o cache local e o ack nunca chega). */
export function withTimeout(promise, ms = SEND_TIMEOUT_MS, label = 'operação') {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const e = new Error(`timeout após ${ms}ms: ${label}`);
      e.code = 'timeout';
      reject(e);
    }, ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/** Próximo atraso de re-assinatura (backoff com teto de 15 s). */
export function nextResubscribeDelay(attempt) {
  const i = Math.max(0, Math.min(Math.trunc(attempt) || 0, COMMENT_RESUBSCRIBE_DELAYS.length - 1));
  return COMMENT_RESUBSCRIBE_DELAYS[i];
}

/** Sem snapshot há mais de 60 s (e visível/online) = listener travado. */
export function isSnapshotStale(lastSnapshotAt, nowMs = Date.now()) {
  if (lastSnapshotAt == null) return false;
  return nowMs - lastSnapshotAt > COMMENT_STALE_MS;
}

/** O envio pendente pode ser reutilizado quando é o mesmo texto e o mesmo
 *  alvo de resposta — o retry usa o mesmo id de doc (idempotente). */
export function pendingSendMatches(pending, text, replyTo) {
  if (!pending || typeof pending.id !== 'string' || !pending.id) return false;
  if (pending.text !== String(text ?? '').trim()) return false;
  return (pending.replyTo?.commentId ?? null) === (replyTo?.commentId ?? null);
}

/** Motivos de denúncia (ids gravados; rótulos na UI). */
export const REPORT_REASONS = [
  { id: 'spam', label: 'Spam ou propaganda' },
  { id: 'odio', label: 'Discurso de ódio' },
  { id: 'assedio', label: 'Assédio ou bullying' },
  { id: 'improprio', label: 'Conteúdo impróprio' },
  { id: 'outro', label: 'Outro motivo' },
];

// ── Helpers puros (testáveis em Node) ───────────────────────────────────────

/** Timestamp do Firestore (ou Date/número/string) → milissegundos. null
 *  (serverTimestamp ainda pendente) vale como "agora", igual ao app
 *  (CommentModel.fromDoc usa DateTime.now() quando não há createdAt). */
export function tsToMs(v, nowMs = Date.now()) {
  if (v == null) return nowMs;
  if (typeof v?.toDate === 'function') { const t = v.toDate().getTime(); return Number.isFinite(t) ? t : nowMs; }
  if (v instanceof Date) return v.getTime();
  if (typeof v === 'number') return v;
  const t = Date.parse(String(v));
  return Number.isFinite(t) ? t : nowMs;
}

/** Mesmo formato do app (_timeAgo): 'agora', 'Nmin', 'Nh', 'Nd', 'dd/mm/aaaa'. */
export function timeAgo(ts, nowMs = Date.now()) {
  const ms = tsToMs(ts, nowMs);
  const diff = Math.max(0, nowMs - ms);
  if (diff < 60_000) return 'agora';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}min`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h`;
  if (diff < 7 * 86_400_000) return `${Math.floor(diff / 86_400_000)}d`;
  const d = new Date(ms);
  return `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;
}

/** Contador do botão ("Comentários (N)"): raízes + TODAS as respostas, como
 *  o app (soma repliesCount de cada raiz — não só docs.length). */
export function totalCount(roots = []) {
  return roots.reduce((n, r) => n + 1 + (Number(r?.repliesCount) || 0), 0);
}

/** Mesmo contador, contando SÓ docs confirmados: escritas locais ainda
 *  pendentes (hasPendingWrites) não entram — senão o botão diria "(2)"
 *  por um comentário que nunca chegou ao servidor. */
export function confirmedTotalCount(roots = []) {
  return roots.filter((r) => !r?.pending).reduce((n, r) => n + 1 + (Number(r?.repliesCount) || 0), 0);
}

/** Comentários ocultos pela moderação (campo `hidden`) só aparecem para
 *  admin. O filtro é no cliente, e não na query, porque comentários
 *  antigos não têm o campo `hidden` — igual ao app. */
export function visibleDocs(docs = [], isAdmin = false) {
  return docs.filter((d) => isAdmin || d?.data?.hidden !== true);
}

/** Texto válido para enviar/editar: 1..10000 caracteres (igual às regras). */
export function commentTextOk(text) {
  const t = String(text ?? '').trim();
  return t.length >= 1 && t.length <= COMMENT_MAX_LENGTH;
}

/** Quanto falta do cooldown de 10 s (0 = pode enviar). lastCommentAtMs pode
 *  ser null (nunca comentou). */
export function cooldownWaitMs(lastCommentAtMs, nowMs = Date.now()) {
  if (lastCommentAtMs == null) return 0;
  return Math.max(0, COMMENT_COOLDOWN_MS - (nowMs - lastCommentAtMs));
}

/** Prévia da notificação de resposta: até 120 caracteres (igual ao app). */
export function previewText(text) {
  const t = String(text ?? '').trim();
  return t.length > COMMENT_PREVIEW_CHARS ? `${t.slice(0, COMMENT_PREVIEW_CHARS)}…` : t;
}

/** Ordenação da lista (mais recentes primeiro) e das respostas (antigas
 *  primeiro), como o app. */
export const sortCommentsDesc = (docs = []) => [...docs].sort((a, b) => tsToMs(b?.data?.createdAt) - tsToMs(a?.data?.createdAt));
export const sortRepliesAsc = (docs = []) => [...docs].sort((a, b) => tsToMs(a?.data?.createdAt) - tsToMs(b?.data?.createdAt));

/** Payload de um comentário-raiz — o conjunto EXATO de campos que as regras
 *  aceitam (commentFieldsOk + repliesCount 0). Campos opcionais ausentes são
 *  omitidos: o SDK JS recusa `undefined` e as regras aceitam a ausência. */
export function buildRootPayload({ user, xp, text }) {
  const p = {
    userId: user.uid,
    userName: displayNameOf(user, xp),
    text: String(text).trim(),
    createdAt: 'serverTimestamp',
    userLevel: xp?.level ?? 1,
    userAchievements: Array.isArray(xp?.achievements) ? [...xp.achievements] : [],
    userAvatarId: xp?.avatarId || 'animais_01',
    likesCount: 0,
    repliesCount: 0,
  };
  if (xp?.username) p.username = xp.username;
  if (xp?.photoUrl) p.userPhotoUrl = xp.photoUrl;
  if (xp?.equippedPremiumAvatarId) p.userEquippedPremiumAvatarId = xp.equippedPremiumAvatarId;
  if (xp?.equippedPetId) p.userEquippedPetId = xp.equippedPetId;
  return p;
}

/** Payload de uma resposta — igual ao raiz, sem repliesCount e com
 *  replyToUsername (igual ao app). */
export function buildReplyPayload({ user, xp, text, replyToUsername }) {
  const p = buildRootPayload({ user, xp, text });
  delete p.repliesCount;
  if (replyToUsername) p.replyToUsername = replyToUsername;
  return p;
}

/** Nome de exibição no comentário: mesmo fallback do app
 *  (displayName ?? prefixo do e-mail ?? 'Leitor'). */
export function displayNameOf(user, xp) {
  return (user?.displayName || '').trim()
    || (xp?.displayName || '').trim()
    || (user?.email || '').split('@')[0]
    || 'Leitor';
}

/** Id determinístico da notificação (igual ao app — AppNotificationService):
 *  reply_{post}_{resposta} para resposta; like_{post}_{item}_{ator} para
 *  curtida (item = resposta curtida, ou o próprio comentário). */
export function notificationId({ kind, postId, commentId, replyId = null, actorUid }) {
  if (kind === 'reply') return `reply_${postId}_${replyId ?? commentId}`;
  return `like_${postId}_${replyId ?? commentId}_${actorUid}`;
}

/** Id determinístico da denúncia: 1 denúncia por usuário/item. Raiz:
 *  report_{post}_{comentário}_{denunciante}; resposta:
 *  report_{post}_{pai}_{resposta}_{denunciante}. */
export function reportId({ postId, commentId, parentCommentId = null, replyId = null, reporterUid }) {
  return replyId
    ? `report_${postId}_${parentCommentId}_${replyId}_${reporterUid}`
    : `report_${postId}_${commentId}_${reporterUid}`;
}

/** Campos da denúncia (conjunto exato aceito pelas regras). */
export function buildReportFields({ postId, commentId, parentCommentId = null, replyId = null, reporterUid, reason }) {
  const f = {
    postId, commentId, reporterUid, reason,
    status: 'open',
    createdAt: 'serverTimestamp',
  };
  if (parentCommentId) f.parentCommentId = parentCommentId;
  if (replyId) f.replyId = replyId;
  return f;
}

// ── Acesso ao Firestore ─────────────────────────────────────────────────────
// Via sdkHandles() (como account-delete.js): firebase.js continua sem
// updateDoc/deleteDoc/addDoc/runTransaction (guarda em security.test.mjs).
let sdkCache = null;
async function sdk() {
  if (!sdkCache) sdkCache = await F.sdkHandles();
  return sdkCache;
}
const colRef = (fsM, db, postId) => fsM.collection(db, 'comments', postId, 'postComments');
const rootRef = (fsM, db, postId, commentId) => fsM.doc(db, 'comments', postId, 'postComments', commentId);
const replyRef = (fsM, db, postId, parentId, replyId) => fsM.doc(db, 'comments', postId, 'postComments', parentId, 'replies', replyId);
const itemRef = (fsM, db, postId, commentId, parentId) =>
  (parentId ? replyRef(fsM, db, postId, parentId, commentId) : rootRef(fsM, db, postId, commentId));
const likesRef = (fsM, db, postId, commentId, parentId, uid) =>
  fsM.doc(db, 'comments', postId, 'postComments', ...(parentId ? [parentId, 'replies', commentId] : [commentId]), 'likes', uid);

/** Checa suspensão (suspensions/{uid}, legível pelo próprio dono):
 *  { active, permanent, untilMs, reason } — mesmo critério do app
 *  (_passesSendChecks) e das regras (isSuspended). */
export async function checkSuspension(uid) {
  const { db, fsM } = await sdk();
  const snap = await fsM.getDoc(fsM.doc(db, 'suspensions', uid));
  if (!snap.exists()) return { active: false };
  const d = snap.data() || {};
  const untilMs = d.until ? tsToMs(d.until) : null;
  const active = untilMs == null || Date.now() < untilMs;
  return { active, permanent: untilMs == null, untilMs, reason: String(d.reason || '').trim() };
}

/** Checa se o usuário é admin (admins/{uid}, legível pelo próprio dono) —
 *  igual a isAdmin() das regras. Sem isso o portal não mostraria a
 *  moderação (ocultar/restaurar/excluir alheio). */
export async function checkIsAdmin(uid) {
  const { db, fsM } = await sdk();
  const snap = await fsM.getDoc(fsM.doc(db, 'admins', uid));
  return snap.exists();
}

/** Comentários ativos? app_config/global.commentsEnabled (padrão true, igual
 *  ao app — AppGlobalConfig). Os já existentes continuam visíveis; só o
 *  envio de novos é bloqueado. */
export async function commentsEnabled() {
  try {
    const cfg = await fetchAppConfig();
    return cfg?.commentsEnabled !== false;
  } catch { return true; }
}

// ── Ações (espelham CommentsSection/XpService, com as MESMAS escritas) ────

/** Envia um comentário-raiz ou uma resposta, num ÚNICO batch (igual ao app):
 *  o item + (resposta: repliesCount +1 e lastReplyId no pai) +
 *  users_xp.lastCommentAt = agora. As regras recusam o batch sem a marca
 *  anti-spam ou com menos de 10 s desde o último envio. Devolve o id criado.
 *  `id` opcional: o retry de um envio que estourou o timeout reutiliza o
 *  MESMO id — o `set()` no mesmo doc é idempotente e não duplica. */
export async function sendComment({ postId, text, replyTo = null, id = null }) {
  const { db, fsM, auth } = await sdk();
  const user = auth.currentUser;
  if (!user) { const e = new Error('login'); e.code = 'login-required'; throw e; }
  if (!commentTextOk(text)) { const e = new Error('text'); e.code = 'invalid-text'; throw e; }
  const xp = await F.getXpProfile(user.uid);
  const batch = fsM.writeBatch(db);
  let docId;
  if (replyTo) {
    const ref = id
      ? fsM.doc(fsM.collection(db, 'comments', postId, 'postComments', replyTo.commentId, 'replies'), id)
      : fsM.doc(fsM.collection(db, 'comments', postId, 'postComments', replyTo.commentId, 'replies'));
    docId = ref.id;
    batch.set(ref, realPayload(buildReplyPayload({ user, xp, text, replyToUsername: replyTo.username }), fsM));
    batch.update(rootRef(fsM, db, postId, replyTo.commentId), {
      repliesCount: fsM.increment(1),
      lastReplyId: ref.id,
    });
  } else {
    const ref = id ? fsM.doc(db, 'comments', postId, 'postComments', id) : fsM.doc(colRef(fsM, db, postId));
    docId = ref.id;
    batch.set(ref, realPayload(buildRootPayload({ user, xp, text }), fsM));
  }
  batch.update(fsM.doc(db, 'users_xp', user.uid), { lastCommentAt: fsM.serverTimestamp() });
  await batch.commit();
  return { id: docId, parentId: replyTo?.commentId ?? null };
}

/** Gera o id do doc ANTES de enviar, para o retry reutilizar o mesmo id.
 *  O doc só existe depois do batch.commit() — o id em si é só um nome. */
async function newPendingId({ postId, replyTo = null }) {
  const { db, fsM } = await sdk();
  const ref = replyTo
    ? fsM.doc(fsM.collection(db, 'comments', postId, 'postComments', replyTo.commentId, 'replies'))
    : fsM.doc(colRef(fsM, db, postId));
  return ref.id;
}

/** Verdadeiro quando o doc já existe NO SERVIDOR (getDocFromServer quando
 *  disponível — o getDoc comum pode devolver o cache e dizer que não existe
 *  uma escrita que já chegou). Usado antes do retry: se a primeira tentativa
 *  chegou sem o ack, o retry vira sucesso sem segunda escrita. */
export async function commentExists({ postId, commentId, parentId = null }) {
  const { db, fsM } = await sdk();
  const ref = itemRef(fsM, db, postId, commentId, parentId);
  const get = typeof fsM.getDocFromServer === 'function' ? fsM.getDocFromServer : fsM.getDoc;
  const snap = await get(ref);
  return snap.exists();
}

/** Troca os marcadores 'serverTimestamp' do payload puro pelo valor real do SDK. */
function realPayload(p, fsM) {
  const out = { ...p };
  if (out.createdAt === 'serverTimestamp') out.createdAt = fsM.serverTimestamp();
  return out;
}

/** Edita o próprio texto (só o autor — as regras recusam qualquer outro
 *  campo ou autor). Marca edited + editedAt, igual ao app. */
export async function editCommentText({ postId, commentId, parentId = null, text }) {
  const { db, fsM } = await sdk();
  if (!commentTextOk(text)) { const e = new Error('text'); e.code = 'invalid-text'; throw e; }
  await fsM.updateDoc(itemRef(fsM, db, postId, commentId, parentId), {
    text: String(text).trim(),
    edited: true,
    editedAt: fsM.serverTimestamp(),
  });
}

/** Exclui um comentário-raiz (autor ou admin) ou uma resposta (autor ou
 *  admin). A resposta sai no MESMO batch com o decremento do contador do
 *  pai e lastReplyId apontando para ela — igual ao app (_deleteReply), e é
 *  o que as regras exigem (repliesCountBumpOk). */
export async function deleteCommentItem({ postId, commentId, parentId = null }) {
  const { db, fsM } = await sdk();
  if (!parentId) {
    await fsM.deleteDoc(rootRef(fsM, db, postId, commentId));
    return;
  }
  const batch = fsM.writeBatch(db);
  batch.delete(replyRef(fsM, db, postId, parentId, commentId));
  batch.update(rootRef(fsM, db, postId, parentId), {
    repliesCount: fsM.increment(-1),
    lastReplyId: commentId,
  });
  await batch.commit();
}

/** Oculta (admin) ou restaura (admin) um comentário/resposta — igual ao
 *  AdminCommentService.hideComment/restoreComment do app. */
export async function setCommentHidden({ postId, commentId, parentId = null, hidden }) {
  const { db, fsM } = await sdk();
  const ref = itemRef(fsM, db, postId, commentId, parentId);
  if (hidden) await fsM.updateDoc(ref, { hidden: true, hiddenAt: fsM.serverTimestamp() });
  else await fsM.updateDoc(ref, { hidden: false, hiddenAt: fsM.deleteField() });
}

/** Curtir/descurtir — transação (igual a XpService.likeComment/unlikeComment):
 *  o doc likes/{uid} e o contador likesCount ±1 juntos; sem isso as regras
 *  recusam (likesCountBumpOk). Sem auto-curtida. Devolve true quando uma
 *  curtida NOVA foi criada (só aí há XP + notificação). */
export async function toggleLike({ postId, commentId, parentId = null, authorUid }) {
  const { db, fsM, auth } = await sdk();
  const user = auth.currentUser;
  if (!user) { const e = new Error('login'); e.code = 'login-required'; throw e; }
  if (user.uid === authorUid) return false; // sem auto-curtida (igual ao app)
  const ref = itemRef(fsM, db, postId, commentId, parentId);
  const like = likesRef(fsM, db, postId, commentId, parentId, user.uid);
  let created = false;
  await fsM.runTransaction(db, async (tx) => {
    created = false;
    const snap = await tx.get(like);
    if (snap.exists()) {
      tx.delete(like);
      tx.update(ref, { likesCount: fsM.increment(-1) });
    } else {
      tx.set(like, { likerUid: user.uid, createdAt: fsM.serverTimestamp() });
      tx.update(ref, { likesCount: fsM.increment(1) });
      created = true;
    }
  });
  return created;
}

/** Denuncia um comentário/resposta. Id determinístico = 1 denúncia por
 *  usuário/item; a segunda tentativa é recusada pelas regras (sem update
 *  para o denunciante) e a UI avisa. As regras exigem que o alvo exista. */
export async function reportCommentItem({ postId, commentId, parentId = null, reason }) {
  const { db, fsM, auth } = await sdk();
  const user = auth.currentUser;
  if (!user) { const e = new Error('login'); e.code = 'login-required'; throw e; }
  if (!REPORT_REASONS.some((r) => r.id === reason)) { const e = new Error('reason'); e.code = 'invalid-reason'; throw e; }
  const id = reportId({ postId, commentId, parentCommentId: parentId, replyId: parentId ? commentId : null, reporterUid: user.uid });
  const fields = realPayload(buildReportFields({
    postId, commentId, parentCommentId: parentId, replyId: parentId ? commentId : null,
    reporterUid: user.uid, reason,
  }), fsM);
  await fsM.setDoc(fsM.doc(db, 'comment_reports', id), fields);
}

/** Notificação de resposta (igual a AppNotificationService.notifyCommentReply):
 *  doc notifications/reply_{post}_{resposta} + push via Worker
 *  /v1/notify/comment (kind reply). Silenciosa em falha — a resposta já
 *  foi publicada; a notificação é um plus. */
export async function notifyReply({ recipientUserId, postId, postTitle, commentId, replyId, preview, actor }) {
  if (!recipientUserId || recipientUserId === actor.uid) return;
  const { db, fsM } = await sdk();
  const id = notificationId({ kind: 'reply', postId, commentId, replyId, actorUid: actor.uid });
  try {
    await fsM.setDoc(fsM.doc(db, 'notifications', id), {
      recipientUserId,
      type: 'comment_reply',
      actorUserId: actor.uid,
      actorUserName: actor.name,
      ...(actor.photoUrl ? { actorPhotoUrl: actor.photoUrl } : {}),
      postId, postTitle, commentId, replyId,
      previewText: preview,
      createdAt: fsM.serverTimestamp(),
      read: false,
    });
  } catch { return; }
  postWorker('/v1/notify/comment', { kind: 'reply', postId, commentId, replyId, recipientUserId });
}

/** Notificação de curtida (igual a AppNotificationService.notifyCommentLike):
 *  doc notifications/like_{post}_{item}_{ator}; se já existe (curtiu,
 *  descurtiu e curtiu de novo), só reabre (read false + createdAt) sem
 *  push repetido. Push via Worker /v1/notify/comment (kind like). */
export async function notifyLike({ recipientUserId, postId, postTitle, commentId, replyId = null, actor }) {
  if (!recipientUserId || recipientUserId === actor.uid) return;
  const { db, fsM } = await sdk();
  const id = notificationId({ kind: 'like', postId, commentId, replyId, actorUid: actor.uid });
  const ref = fsM.doc(db, 'notifications', id);
  try {
    const snap = await fsM.getDoc(ref);
    if (snap.exists()) {
      await fsM.updateDoc(ref, { read: false, createdAt: fsM.serverTimestamp() });
      return;
    }
    await fsM.setDoc(ref, {
      recipientUserId,
      type: 'comment_like',
      actorUserId: actor.uid,
      actorUserName: actor.name,
      ...(actor.photoUrl ? { actorPhotoUrl: actor.photoUrl } : {}),
      postId, postTitle, commentId,
      ...(replyId ? { replyId } : {}),
      createdAt: fsM.serverTimestamp(),
      read: false,
    });
  } catch { return; }
  postWorker('/v1/notify/comment', { kind: 'like', postId, commentId, ...(replyId ? { replyId } : {}), recipientUserId });
}

// ── UI ──────────────────────────────────────────────────────────────────────

/** Snapshot de doc com a marca de escrita pendente: `pending` é true quando
 *  o doc só existe no cache local (hasPendingWrites) — a escrita ainda não
 *  foi confirmada pelo servidor. Sem isso a UI finge que o comentário foi
 *  publicado quando ele só existe no aparelho. */
function docSnap(d) { return { id: d.id, data: d.data() || {}, pending: d.metadata?.hasPendingWrites === true }; }

/** Nome do autor com efeitos (nome personalizado Premium) + selo de
 *  assinante, como no perfil. Sem assinatura vigente, nome padrão. */
function authorNameHtml({ doc, live, isOwn }) {
  const d = doc.data;
  const style = live ? parseNameStyle(live.nameStyle, live) : null;
  const name = styledNameHtml(d.userName || 'Anônimo', style);
  const premium = live ? activePremiumTier(live) !== 'none' : false;
  return `<button type="button" class="cm-name${isOwn ? ' cm-own' : ''}" data-action="open-profile" data-user-id="${esc(d.userId)}">${name}</button>`
    + (premium ? subscriberBadgeHtml(13) : '')
    + (isOwn ? '<span class="cm-eu">EU</span>' : '');
}

function commentTextHtml(doc, expandedKey, expandedText) {
  const d = doc.data;
  const mention = d.replyToUsername ? `<span class="cm-mention">@${esc(d.replyToUsername)}</span> ` : '';
  const text = String(d.text || '');
  const isLong = text.length > COMMENT_TEXT_LIMIT;
  const showFull = expandedText.has(expandedKey);
  const visible = (isLong && !showFull) ? `${text.slice(0, COMMENT_TEXT_LIMIT).trimEnd()}...` : text;
  return `<div class="cm-text">${mention}${esc(visible).replace(/\n/g, '<br>')}`
    + (isLong ? `<button type="button" class="cm-more" data-action="ver-mais" data-key="${esc(expandedKey)}">${showFull ? 'ver menos' : 'ver mais'}</button>` : '')
    + `</div>`;
}

function likeButtonHtml({ path, liked, count, disabled }) {
  return `<button type="button" class="cm-like${liked ? ' cm-liked' : ''}" data-action="like" data-path="${esc(path)}" aria-pressed="${liked}" aria-label="Curtir"${disabled ? ' disabled' : ''}>`
    + `<span aria-hidden="true">${liked ? '♥' : '♡'}</span>${count > 0 ? `<span>${count}</span>` : ''}</button>`;
}

function menuItemsHtml({ isOwn, canDelete, isAdmin, hidden }) {
  const items = [];
  if (isOwn) items.push('<button type="button" data-action="edit">Editar</button>');
  if (canDelete) items.push('<button type="button" data-action="delete" class="cm-danger">Excluir</button>');
  if (isAdmin) items.push(hidden
    ? '<button type="button" data-action="restore">Restaurar</button>'
    : '<button type="button" data-action="hide">Ocultar</button>');
  if (!isOwn) items.push('<button type="button" data-action="report">Denunciar</button>');
  return items.join('');
}

/** Um comentário-raiz ou uma resposta, com avatar+aura, nome, metadados,
 *  texto, curtir/responder e menu — igual ao _CommentTile/_ReplyTile. */
function tileHtml(state, doc, parentId) {
  const d = doc.data;
  const isOwn = !!state.user && d.userId === state.user.uid;
  const canDelete = isOwn || state.isAdmin;
  const live = state.authors.get(d.userId)?.data ?? null;
  const level = clampLevel(live?.level ?? d.userLevel ?? 1);
  const photoUrl = live?.photoUrl ?? d.userPhotoUrl;
  const key = `${parentId || ''}:${doc.id}`;
  const path = parentId
    ? `comments/${state.postId}/postComments/${parentId}/replies/${doc.id}`
    : `comments/${state.postId}/postComments/${doc.id}`;
  const liked = state.likeState.get(path) === true;
  const isEditing = state.editing?.id === doc.id && (state.editing?.parentId || null) === (parentId || null);
  const menuOpen = state.openMenu === key;
  const hidden = d.hidden === true;
  const repliesCount = Number(d.repliesCount) || 0;
  const repliesOpen = state.expandedReplies.has(doc.id);
  const replies = parentId ? [] : (state.replies.get(doc.id) || []);
  // O menu (⋮) só aparece quando há pelo menos uma ação — igual ao app.
  // Deslogado vendo comentário alheio não tem ação nenhuma: sem menu.
  const menuItems = state.user ? menuItemsHtml({ isOwn, canDelete, isAdmin: state.isAdmin, hidden }) : '';
  // Escrita ainda não confirmada pelo servidor: o tile mostra o selo
  // "Enviando…" (nunca finge que foi publicado — ver docSnap).
  const pending = doc.pending === true;
  return `<article class="cm-tile${hidden ? ' cm-hidden-tile' : ''}${parentId ? ' cm-tile--reply' : ''}${pending ? ' cm-pending' : ''}${state.highlight?.commentId === doc.id && !parentId ? ' cm-highlight' : ''}" data-comment-id="${esc(doc.id)}" data-parent-id="${esc(parentId || '')}"${parentId ? ` data-reply-id="${esc(doc.id)}"` : ''}>
    <button type="button" class="cm-avatar" data-action="open-profile" data-user-id="${esc(d.userId)}" aria-label="Ver perfil de ${esc(d.userName || 'Anônimo')}">${avatarHtml({ level, size: parentId ? 28 : 36, photoUrl, name: d.userName, premiumAvatarId: pavKey(live), checkinRewardKey: live?.equippedCheckinRewardId })}</button>
    <div class="cm-tile-body">
      <div class="cm-head">
        <div class="cm-head-id">${authorNameHtml({ doc, live, isOwn })}</div>
        <div class="cm-head-side"><span class="cm-time">${timeAgo(d.createdAt)}</span>
          ${pending ? '<span class="cm-pending-badge">Enviando…</span>' : ''}
          ${d.edited ? '<span class="cm-edited">· editado</span>' : ''}
          ${hidden && state.isAdmin ? '<span class="cm-hidden-badge">Oculto</span>' : ''}
          ${menuItems ? `<div class="cm-menu-wrap"><button type="button" class="cm-menu-btn" data-action="menu" data-key="${esc(key)}" aria-label="Opções" aria-haspopup="true">⋮</button>${menuOpen ? `<div class="cm-menu" role="menu">${menuItems}</div>` : ''}</div>` : ''}
        </div>
      </div>
      ${isEditing
        ? `<div class="cm-edit"><textarea rows="3" data-edit-id="${esc(doc.id)}" data-edit-parent="${esc(parentId || '')}" aria-label="Editar comentário">${esc(state.editDraft)}</textarea>
            <div class="cm-edit-actions"><button type="button" class="btn btn--ghost" data-action="cancel-edit">Cancelar</button>
            <button type="button" class="btn" data-action="save-edit" data-id="${esc(doc.id)}" data-parent="${esc(parentId || '')}">Salvar</button></div></div>`
        : commentTextHtml(doc, key, state.expandedText)}
      <div class="cm-actions">
        ${likeButtonHtml({ path, liked, count: Number(d.likesCount) || 0, disabled: isOwn })}
        <button type="button" class="cm-reply-btn" data-action="reply" data-id="${esc(doc.id)}" data-parent="${esc(parentId || '')}" data-user-id="${esc(d.userId)}" data-username="${esc(d.username || '')}" data-user-name="${esc(d.userName || '')}">Responder</button>
      </div>
      ${!parentId && repliesCount > 0 ? `<button type="button" class="cm-replies-toggle" data-action="toggle-replies" data-id="${esc(doc.id)}"><span class="cm-replies-line" aria-hidden="true"></span>${repliesOpen ? 'Ocultar respostas' : `Ver ${repliesCount} ${repliesCount === 1 ? 'resposta' : 'respostas'}`}</button>` : ''}
      ${!parentId && repliesOpen ? `<div class="cm-replies">${replies.map((r) => tileHtml(state, r, doc.id)).join('') || '<p class="muted">Carregando respostas…</p>'}</div>` : ''}
    </div>
  </article>`;
}

function composerHtml(state) {
  if (!state.enabled) {
    return `<div class="cm-disabled"><span aria-hidden="true">💬</span><p>Os comentários estão temporariamente desativados.</p></div>`;
  }
  if (!state.user) {
    return `<p class="cm-login">Faça login para comentar. <a href="/entrar" data-link>Entrar</a></p>`;
  }
  const mine = state.myXp || {};
  const level = clampLevel(mine.level ?? 1);
  return `${state.replyingTo ? `<div class="cm-replying"><span aria-hidden="true">↩</span><span>Respondendo a @${esc(state.replyingTo.username || state.replyingTo.userName)}</span><button type="button" data-action="cancel-reply" aria-label="Cancelar resposta">×</button></div>` : ''}
  <div class="cm-input-row">${avatarHtml({ level, size: 36, photoUrl: mine.photoUrl, name: displayNameOf(state.user, mine), premiumAvatarId: pavKey(mine), checkinRewardKey: mine?.equippedCheckinRewardId })}
    <textarea rows="2" placeholder="O que achou desta notícia?" aria-label="Escrever comentário" ${state.sending ? 'disabled' : ''}>${esc(state.composerDraft)}</textarea></div>
  <div class="cm-input-foot"><span><span aria-hidden="true">★</span> Ganhe XP ao comentar</span>
    <button type="button" class="btn" data-action="send" ${state.sending ? 'disabled' : ''}>${state.sending ? 'Enviando…' : 'ENVIAR'}</button></div>
  <p class="cm-status" role="status" aria-live="polite">${esc(state.status || '')}</p>`;
}

// ── Sheet de perfil do autor (igual a _CommentUserProfileSheet) ────────────
function profileSheetHtml({ doc, live, uid }) {
  const d = doc?.data || {};
  const xp = live || {};
  const level = clampLevel(xp.level ?? d.userLevel ?? 1);
  const name = d.userName || xp.displayName || 'Anônimo';
  const username = xp.username ?? d.username;
  const photoUrl = xp.photoUrl ?? d.userPhotoUrl;
  const style = live ? parseNameStyle(live.nameStyle, live) : null;
  const premium = live ? activePremiumTier(live) !== 'none' : false;
  const birth = xp.showAge && xp.publicBirthDate ? xp.publicBirthDate : null;
  const age = birth ? ageOn(birth.toDate ? birth.toDate() : birth) : null;
  const totalXp = Number(xp.totalXp) || 0;
  const byId = new Map(ACHIEVEMENTS.map((a) => [a.id, a]));
  const achs = Array.isArray(xp.achievements) ? xp.achievements : (d.userAchievements || []);
  return `<div class="cm-sheet">
    <div class="cm-sheet-head">${avatarHtml({ level, size: 60, photoUrl, name, premiumAvatarId: pavKey(live), checkinRewardKey: live?.equippedCheckinRewardId })}
      <div><div class="cm-sheet-name">${styledNameHtml(name, style)}${premium ? subscriberBadgeHtml(16, { compact: false }) : ''}</div>
      ${username ? `<p class="cm-sheet-user">@${esc(username)}</p>` : ''}
      ${age != null ? `<p class="muted">${age} anos</p>` : ''}
      <p class="muted">Nível ${level} · ${esc(levelTitle(level))} · ${esc(rarityLabel(level))}</p>
      <p class="cm-sheet-pet">${petInlineHtml({ level, petId: xp.equippedPetId ?? d.userEquippedPetId })}${totalXp > 0 ? `<span class="muted">${totalXp} XP</span>` : ''}</p></div></div>
    ${achs.length ? `<div class="cm-sheet-achs">${achs.map((a) => `<span class="cm-ach" title="${esc(byId.get(a)?.description || a)}">${esc(byId.get(a)?.title || a)}</span>`).join('')}</div>` : '<p class="muted">Sem conquistas ainda.</p>'}
  </div>`;
}

// ── Modal genérico (reusa as classes do modal de personalização do nome) ──
function openModal(html) {
  const overlay = document.createElement('div');
  overlay.className = 'ns-modal-overlay';
  overlay.innerHTML = `<div class="ns-modal" role="dialog" aria-modal="true">${html}</div>`;
  overlay.addEventListener('click', (e) => { if (e.target === overlay || e.target.closest('[data-close]')) overlay.remove(); });
  document.body.appendChild(overlay);
  return overlay;
}

function confirmModal({ title, message }) {
  return new Promise((resolve) => {
    const overlay = openModal(`<div class="ns-modal-head"><span class="ns-modal-title">${esc(title)}</span>
      <button type="button" class="ns-close" aria-label="Fechar" data-close>×</button></div>
      <div class="ns-modal-body"><p class="cfm-msg">${esc(message).replace(/\n/g, '<br>')}</p>
      <div class="cfm-actions"><button type="button" class="btn btn--ghost" data-close>Cancelar</button>
      <button type="button" class="btn btn--danger" data-confirm>Excluir</button></div></div>`);
    overlay.addEventListener('click', (e) => {
      if (e.target.closest('[data-confirm]')) { overlay.remove(); resolve(true); }
      else if (e.target === overlay || e.target.closest('[data-close]')) { overlay.remove(); resolve(false); }
    });
  });
}

// ── Montagem ────────────────────────────────────────────────────────────────

function toast(msg) {
  let el = document.querySelector('.cm-toast');
  if (!el) {
    el = document.createElement('div');
    el.className = 'cm-toast';
    el.setAttribute('role', 'status');
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.classList.add('cm-toast--show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('cm-toast--show'), 4000);
}

/** Monta a seção de comentários numa matéria. Devolve a função de desmontar
 *  (para o roteador chamar ao trocar de tela). Deep-link de notificação:
 *  ?c=<comentário>&r=<resposta> abre expandido e destaca o item. */
export function mountComments({ postId, postTitle, mountEl }) {
  const params = new URLSearchParams(location.search);
  const state = {
    postId, postTitle, mountEl,
    user: null, myXp: null, isAdmin: false, enabled: true,
    expanded: !!(params.get('c') || params.get('r')),
    roots: [], list: [],
    replies: new Map(), expandedReplies: new Set(), expandedText: new Set(),
    editing: null, editDraft: '', replyingTo: null, composerDraft: '',
    sending: false, status: '', openMenu: null,
    authors: new Map(), likeState: new Map(),
    pendingSend: null, // envio que estourou o timeout: { id, parentId, text, replyTo }
    fromCache: false, // último snapshot veio do cache (offline)
    stale: false, // listener sem snapshot recente
    lastSnapshotAt: null, // ms do último snapshot (lista ou contador)
    highlight: params.get('c') ? { commentId: params.get('c'), replyId: params.get('r') || null } : null,
    highlightDone: false,
    unsubs: [], replySubs: new Map(), likeSubs: new Map(), authorSubs: new Map(),
    destroyed: false,
  };

  const $ = (sel) => mountEl.querySelector(sel);

  function renderShell() {
    if (state.destroyed) return;
    // O shell só é construído uma vez: os snapshots do contador só atualizam
    // o botão, para não destruir o compositor (e o foco de quem digita)
    // a cada comentário novo.
    if (!mountEl.querySelector('.cm')) {
      mountEl.innerHTML = `<section class="cm" aria-label="Comentários">
      <button type="button" class="cm-toggle" data-action="toggle" aria-expanded="${state.expanded}">
        <span aria-hidden="true">💬</span><span class="cm-toggle-label"></span>
        <span class="cm-chevron" aria-hidden="true"></span></button>
      <div class="cm-body"${state.expanded ? '' : ' hidden'}>
        <div class="cm-composer"></div>
        <div class="cm-list"></div>
      </div></section>`;
      renderComposer();
      renderList();
    }
    const count = confirmedTotalCount(state.roots);
    const toggle = $('.cm-toggle');
    if (toggle) {
      toggle.setAttribute('aria-expanded', String(state.expanded));
      toggle.querySelector('.cm-toggle-label').textContent = count > 0 ? `Comentários (${count})` : 'Comentar';
      toggle.querySelector('.cm-chevron').textContent = state.expanded ? '▴' : '▾';
    }
    const body = $('.cm-body');
    if (body) body.hidden = !state.expanded;
  }

  function renderComposer() {
    if (state.destroyed) return;
    const el = $('.cm-composer');
    if (!el) return;
    const hadFocus = document.activeElement === el.querySelector('textarea');
    el.innerHTML = composerHtml(state);
    if (hadFocus) { const ta = el.querySelector('textarea'); if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); } }
  }

  function renderList() {
    if (state.destroyed) return;
    const el = $('.cm-list');
    if (!el) return;
    // Preserva o foco/rascunho do campo de edição inline entre re-renders.
    const active = document.activeElement;
    const editFocus = active?.dataset?.editId ? { id: active.dataset.editId, start: active.selectionStart, end: active.selectionEnd } : null;
    const docs = visibleDocs(state.list, state.isAdmin);
    const notice = state.fromCache
      ? '<p class="cm-stale">Você está offline — mostrando os comentários salvos.</p>'
      : state.stale
        ? '<p class="cm-stale">Atualizando comentários…</p>'
        : '';
    el.innerHTML = notice + (!state.list.length
      ? '<p class="cm-empty">Ainda não há comentários. Seja o primeiro!</p>'
      : docs.length ? docs.map((doc) => tileHtml(state, doc, null)).join('') : '<p class="cm-empty">Nenhum comentário visível.</p>');
    activateAuras(el);
    paintPetCanvases(el);
    paintNameCanvases(el);
    paintPremiumAvatarCanvases(el);
    startPremiumAvatarAnim();
    startAvatarPhotoCycles();
    if (editFocus) {
      const ta = el.querySelector(`[data-edit-id="${CSS.escape(editFocus.id)}"]`);
      if (ta) { ta.focus(); try { ta.setSelectionRange(editFocus.start, editFocus.end); } catch { /* ignora */ } }
    }
    syncAuthors();
    syncLikeSubs();
    maybeHighlight();
  }

  // ── Assinaturas ──────────────────────────────────────────────────────────
  // Os listeners do Firestore podem morrer (erro) ou travar em silêncio
  // (stream emperrado sem erro nem dados) — nos dois casos a lista congela
  // e o comentário postado no app nunca aparece no site. Por isso: erro →
  // re-assinatura com backoff; watchdog → re-assinatura quando não há
  // snapshot há 60 s; volta de rede/aba visível → re-assinatura se velho.
  let listUnsub = null, countUnsub = null;
  let subAttempts = 0;
  let resubTimer = null;

  function noteSnapshot() {
    state.lastSnapshotAt = Date.now();
    state.stale = false;
  }

  function markStale() {
    if (!state.stale) { state.stale = true; renderList(); }
  }

  function scheduleResubscribe() {
    if (state.destroyed || resubTimer) return;
    const delay = nextResubscribeDelay(subAttempts);
    subAttempts += 1;
    resubTimer = setTimeout(() => {
      resubTimer = null;
      if (!state.destroyed) subscribe().catch(() => {});
    }, delay);
  }

  function onSubError() {
    // Erro do listener: marca a UI como desatualizada e tenta de novo.
    markStale();
    scheduleResubscribe();
  }

  async function subscribe() {
    let db, fsM;
    try { ({ db, fsM } = await sdk()); } catch { scheduleResubscribe(); return; }
    if (state.destroyed) return;
    try {
      if (listUnsub) { try { listUnsub(); } catch { /* ignora */ } listUnsub = null; }
      if (countUnsub) { try { countUnsub(); } catch { /* ignora */ } countUnsub = null; }
      const base = colRef(fsM, db, postId);
      state.lastSnapshotAt = Date.now();
      countUnsub = fsM.onSnapshot(
        fsM.query(base, fsM.orderBy('createdAt', 'desc')),
        (snap) => { noteSnapshot(); state.roots = snap.docs.map(docSnap); renderShell(); },
        onSubError,
      );
      listUnsub = fsM.onSnapshot(
        fsM.query(base, fsM.orderBy('createdAt', 'desc'), fsM.limit(COMMENT_LIST_LIMIT)),
        (snap) => {
          noteSnapshot();
          state.fromCache = snap.metadata?.fromCache === true;
          state.list = sortCommentsDesc(snap.docs.map(docSnap));
          renderList();
        },
        onSubError,
      );
      state.unsubs.push(countUnsub, listUnsub);
    } catch { onSubError(); }
  }

  /** Recuperação pontual via getDocs (sem depender do listener): usada
   *  pelo watchdog quando o stream trava. Falha silenciosa — o listener
   *  continua tentando por conta própria. */
  async function refreshListOnce() {
    try {
      const { db, fsM } = await sdk();
      if (state.destroyed) return;
      const snap = await withTimeout(
        fsM.getDocs(fsM.query(colRef(fsM, db, postId), fsM.orderBy('createdAt', 'desc'), fsM.limit(COMMENT_LIST_LIMIT))),
        SEND_TIMEOUT_MS, 'atualização da lista');
      noteSnapshot();
      state.fromCache = snap.metadata?.fromCache === true;
      state.list = sortCommentsDesc(snap.docs.map(docSnap));
      renderList();
    } catch { /* o listener continua tentando */ }
  }

  function watchAuthor(uid) {
    if (state.authorSubs.has(uid)) return;
    sdk().then(({ db, fsM }) => {
      if (state.destroyed || state.authorSubs.has(uid)) return;
      const entry = { data: null };
      state.authors.set(uid, entry);
      const unsub = fsM.onSnapshot(fsM.doc(db, 'users_xp', uid), (s) => {
        entry.data = s.exists() ? s.data() : null;
        renderList();
      }, () => { state.authorSubs.delete(uid); }); // recriado no próximo syncAuthors
      state.authorSubs.set(uid, unsub);
    }).catch(() => {});
  }

  function syncAuthors() {
    const uids = new Set();
    for (const doc of state.list) {
      uids.add(doc.data.userId);
      for (const r of state.replies.get(doc.id) || []) uids.add(r.data.userId);
    }
    uids.forEach((uid) => { if (uid) watchAuthor(uid); });
  }

  function ensureReplySub(parentId) {
    if (state.replySubs.has(parentId)) return;
    sdk().then(({ db, fsM }) => {
      if (state.destroyed || state.replySubs.has(parentId)) return;
      const q = fsM.query(
        fsM.collection(db, 'comments', postId, 'postComments', parentId, 'replies'),
        fsM.orderBy('createdAt', 'asc'),
      );
      const unsub = fsM.onSnapshot(q, (snap) => {
        state.replies.set(parentId, sortRepliesAsc(snap.docs.map(docSnap)));
        renderList();
      }, () => {
        state.replySubs.delete(parentId);
        // Thread ainda aberta: tenta assinar de novo em 5 s.
        if (!state.destroyed && state.expandedReplies.has(parentId)) {
          setTimeout(() => { if (!state.destroyed && state.expandedReplies.has(parentId)) ensureReplySub(parentId); }, 5000);
        }
      });
      state.replySubs.set(parentId, unsub);
    }).catch(() => {});
  }

  function syncLikeSubs() {
    if (!state.user) return;
    sdk().then(({ db, fsM }) => {
      if (state.destroyed || !state.user) return;
      const paths = new Set();
      const collect = (doc, parentId) => {
        const path = parentId
          ? `comments/${postId}/postComments/${parentId}/replies/${doc.id}`
          : `comments/${postId}/postComments/${doc.id}`;
        paths.add(path);
      };
      for (const doc of state.list) {
        collect(doc, null);
        for (const r of state.replies.get(doc.id) || []) collect(r, doc.id);
      }
      for (const [path, unsub] of state.likeSubs) {
        if (!paths.has(path)) { unsub(); state.likeSubs.delete(path); state.likeState.delete(path); }
      }
      for (const path of paths) {
        if (state.likeSubs.has(path)) continue;
        const parts = path.split('/');
        const likeDoc = fsM.doc(db, ...parts, 'likes', state.user.uid);
        const unsub = fsM.onSnapshot(likeDoc, (s) => {
          state.likeState.set(path, s.exists());
          const btn = mountEl.querySelector(`[data-path="${CSS.escape(path)}"]`);
          if (btn) {
            btn.classList.toggle('cm-liked', s.exists());
            btn.setAttribute('aria-pressed', String(s.exists()));
            btn.querySelector('span[aria-hidden]') && (btn.querySelector('span[aria-hidden]').textContent = s.exists() ? '♥' : '♡');
          }
        }, () => { state.likeSubs.delete(path); state.likeState.delete(path); }); // recriado no próximo syncLikeSubs
        state.likeSubs.set(path, unsub);
      }
    }).catch(() => {});
  }

  function maybeHighlight() {
    if (!state.highlight || state.highlightDone || !state.expanded) return;
    const { commentId, replyId } = state.highlight;
    const found = state.list.some((d) => d.id === commentId);
    if (!found) { state.highlightDone = true; return; } // fora dos 50 mais recentes
    if (replyId && !state.expandedReplies.has(commentId)) {
      state.expandedReplies.add(commentId);
      ensureReplySub(commentId);
      renderList();
      return;
    }
    const sel = replyId
      ? `[data-reply-id="${CSS.escape(replyId)}"]`
      : `[data-comment-id="${CSS.escape(commentId)}"]`;
    const el = mountEl.querySelector(sel);
    if (!el) return; // respostas ainda carregando: tenta no próximo render
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.classList.add('cm-highlight');
    state.highlightDone = true;
    setTimeout(() => el.classList.remove('cm-highlight'), 3000);
  }

  // ── Ações da UI ──────────────────────────────────────────────────────────
  function setStatus(msg) { state.status = msg; renderComposer(); }

  // Conclui um envio confirmado: limpa o compositor, credita o XP (uma vez)
  // e notifica o autor da resposta — igual ao fluxo do app.
  function finishSend({ id, parentId, replyTo, text }) {
    state.composerDraft = '';
    state.replyingTo = null;
    state.pendingSend = null;
    state.status = '';
    // XP uma única vez por envio (igual ao _xpAwarded do app).
    awardComment(postId, parentId ?? id, parentId ? id : null);
    toast('+XP Por comentar!');
    if (replyTo && replyTo.userId !== state.user.uid) {
      notifyReply({
        recipientUserId: replyTo.userId, postId, postTitle,
        commentId: replyTo.commentId, replyId: id, preview: previewText(text),
        actor: { uid: state.user.uid, name: displayNameOf(state.user, state.myXp), photoUrl: state.myXp?.photoUrl },
      });
    }
  }

  async function onSend() {
    if (state.sending) return;
    const text = state.composerDraft.trim();
    if (!commentTextOk(text)) { setStatus('Escreva um comentário (até 10.000 caracteres).'); return; }
    if (!state.user) { setStatus('Faça login para comentar.'); return; }
    const replyTo = state.replyingTo;
    const isRetry = pendingSendMatches(state.pendingSend, text, replyTo);
    state.sending = true;
    setStatus('');
    renderComposer();
    try {
      if (!(await withTimeout(commentsEnabled(), SEND_TIMEOUT_MS, 'configuração de comentários'))) { setStatus('Os comentários estão temporariamente desativados.'); return; }
      const susp = await withTimeout(checkSuspension(state.user.uid), SEND_TIMEOUT_MS, 'verificação de suspensão');
      if (susp.active) {
        const reason = susp.reason ? `\nMotivo: ${susp.reason}` : '';
        const until = susp.untilMs ? new Date(susp.untilMs) : null;
        setStatus(susp.permanent
          ? `Você foi banido permanentemente.${reason}`
          : `Você está suspenso até ${until.getDate()}/${until.getMonth() + 1}/${until.getFullYear()}.${reason}`);
        return;
      }
      // Retry de um envio que estourou o timeout: a primeira tentativa pode
      // ter chegado ao servidor sem o ack — confira antes de escrever de novo.
      if (isRetry) {
        let exists = false;
        try {
          exists = await withTimeout(
            commentExists({ postId, commentId: state.pendingSend.id, parentId: state.pendingSend.parentId }),
            SEND_TIMEOUT_MS, 'confirmação do envio');
        } catch { exists = false; }
        if (exists) {
          finishSend({ id: state.pendingSend.id, parentId: state.pendingSend.parentId, replyTo, text });
          return;
        }
      } else {
        const lastMs = state.myXp?.lastCommentAt ? tsToMs(state.myXp.lastCommentAt) : null;
        const wait = cooldownWaitMs(lastMs);
        if (wait > 0) { setStatus(`Aguarde ${Math.ceil(wait / 1000)}s antes de enviar outro comentário.`); return; }
      }
      const pendingId = isRetry
        ? state.pendingSend.id
        : await withTimeout(newPendingId({ postId, replyTo }), SEND_TIMEOUT_MS, 'preparar envio');
      let result;
      try {
        result = await withTimeout(sendComment({ postId, text, replyTo, id: pendingId }), SEND_TIMEOUT_MS, 'envio do comentário');
      } catch (e) {
        if (e?.code === 'timeout') {
          // O doc pode já existir no servidor (só o ack se perdeu): guarde o
          // id para o retry conferir antes de escrever de novo — e NÃO limpe
          // o rascunho, para o usuário reenviar o mesmo texto.
          state.pendingSend = { id: pendingId, parentId: replyTo?.commentId ?? null, text, replyTo };
          setStatus('Não foi possível confirmar o envio. Verifique a conexão e toque em ENVIAR novamente — se o comentário já tiver sido publicado, ele não será duplicado.');
          return;
        }
        throw e;
      }
      finishSend({ ...result, replyTo, text });
    } catch (e) {
      if (e?.code === 'timeout') setStatus('Conexão lenta — não foi possível confirmar agora. Tente novamente.');
      else if (e?.code === 'permission-denied') setStatus(state.pendingSend ? 'Parece que seu comentário já foi enviado — confira na lista abaixo.' : 'Aguarde alguns segundos antes de enviar outro comentário.');
      else if (e?.code === 'login-required') setStatus('Faça login para comentar.');
      else setStatus('Erro ao enviar comentário. Tente novamente.');
    } finally {
      state.sending = false;
      renderComposer();
    }
  }

  async function onLike(btn) {
    if (!state.user) { toast('Faça login para curtir.'); return; }
    const path = btn.dataset.path || '';
    const parts = path.split('/');
    const isReply = parts.includes('replies');
    const commentId = parts[parts.length - 1];
    const parentId = isReply ? parts[parts.length - 3] : null;
    const doc = isReply
      ? (state.replies.get(parentId) || []).find((r) => r.id === commentId)
      : state.list.find((d) => d.id === commentId);
    if (!doc) return;
    if (doc.data.userId === state.user.uid) return; // sem auto-curtida
    try {
      const created = await toggleLike({ postId, commentId, parentId, authorUid: doc.data.userId });
      if (created) {
        awardLike(postId, parentId ?? commentId, parentId ? commentId : null);
        notifyLike({
          recipientUserId: doc.data.userId, postId, postTitle,
          commentId: parentId ?? commentId, replyId: parentId ? commentId : null,
          actor: { uid: state.user.uid, name: displayNameOf(state.user, state.myXp), photoUrl: state.myXp?.photoUrl },
        });
      }
    } catch { toast('Não foi possível curtir agora.'); }
  }

  function findDoc(id, parentId) {
    return parentId
      ? (state.replies.get(parentId) || []).find((r) => r.id === id) || null
      : state.list.find((d) => d.id === id) || null;
  }

  async function onDelete(id, parentId) {
    const doc = findDoc(id, parentId);
    if (!doc) return;
    const isOwn = doc.data.userId === state.user?.uid;
    const ok = await confirmModal({
      title: parentId ? 'Excluir resposta?' : 'Excluir comentário?',
      message: state.isAdmin && !isOwn
        ? `Você está excluindo o comentário de ${doc.data.userName} como administrador.`
        : 'Esta ação não pode ser desfeita.',
    });
    if (!ok) return;
    try {
      await deleteCommentItem({ postId, commentId: id, parentId });
    } catch { toast('Erro ao excluir. Tente novamente.'); }
  }

  async function onReport(id, parentId) {
    const overlay = openModal(`<div class="ns-modal-head"><span class="ns-modal-title">Denunciar comentário</span>
      <button type="button" class="ns-close" aria-label="Fechar" data-close>×</button></div>
      <div class="ns-modal-body"><p class="cfm-msg">Nossa equipe vai analisar a denúncia. Escolha o motivo:</p>
      <div class="cm-report-reasons" role="radiogroup">${REPORT_REASONS.map((r, i) => `<label><input type="radio" name="cm-reason" value="${r.id}"${i === 0 ? ' checked' : ''}> ${esc(r.label)}</label>`).join('')}</div>
      <div class="cfm-actions"><button type="button" class="btn btn--ghost" data-close>Cancelar</button>
      <button type="button" class="btn" data-report-send>Enviar denúncia</button></div></div>`);
    overlay.addEventListener('click', async (e) => {
      if (!e.target.closest('[data-report-send]')) return;
      const reason = overlay.querySelector('input[name="cm-reason"]:checked')?.value || 'outro';
      overlay.remove();
      try {
        await reportCommentItem({ postId, commentId: id, parentId, reason });
        toast('Denúncia enviada. Nossa equipe vai analisar.');
      } catch (err) {
        if (err?.code === 'permission-denied') toast('Você já denunciou este comentário.');
        else toast('Não foi possível enviar a denúncia agora.');
      }
    });
  }

  function openProfileSheet(uid) {
    const doc = state.list.find((d) => d.data.userId === uid)
      || [...state.replies.values()].flat().find((r) => r.data.userId === uid);
    const live = state.authors.get(uid)?.data ?? null;
    const overlay = openModal(`<div class="ns-modal-head"><span class="ns-modal-title">Perfil</span>
      <button type="button" class="ns-close" aria-label="Fechar" data-close>×</button></div>
      <div class="ns-modal-body">${profileSheetHtml({ doc, live, uid })}</div>`);
    activateAuras(overlay);
    paintPetCanvases(overlay);
    paintNameCanvases(overlay);
    paintPremiumAvatarCanvases(overlay);
    startPremiumAvatarAnim();
    startAvatarPhotoCycles();
  }

  // ── Eventos (delegação) ──────────────────────────────────────────────────
  mountEl.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-action]');
    if (!t || !mountEl.contains(t)) return;
    const action = t.dataset.action;
    if (action === 'toggle') {
      state.expanded = !state.expanded;
      renderShell();
      // A seção nasce recolhida e o relógio de name-style.js para
      // quando nada está visível: ao expandir, re-registra os nomes
      // e religa o loop de raios/partículas.
      if (state.expanded) paintNameCanvases(mountEl);
      return;
    }
    if (action === 'menu') {
      state.openMenu = state.openMenu === t.dataset.key ? null : t.dataset.key;
      renderList();
      return;
    }
    if (action === 'ver-mais') {
      const k = t.dataset.key;
      state.expandedText.has(k) ? state.expandedText.delete(k) : state.expandedText.add(k);
      renderList();
      return;
    }
    if (action === 'toggle-replies') {
      const id = t.dataset.id;
      if (state.expandedReplies.has(id)) {
        state.expandedReplies.delete(id);
        state.replySubs.get(id)?.();
        state.replySubs.delete(id);
        state.replies.delete(id);
      } else {
        state.expandedReplies.add(id);
        ensureReplySub(id);
      }
      renderList();
      return;
    }
    if (action === 'reply') {
      // Responder a uma resposta: o pai continua sendo o comentário-raiz
      // (data-parent), e o alvo da notificação é quem escreveu a resposta
      // (data-user-id) — igual ao app.
      state.replyingTo = {
        commentId: t.dataset.parent || t.dataset.id,
        userId: t.dataset.userId,
        username: t.dataset.username || '',
        userName: t.dataset.userName || '',
      };
      state.expanded = true;
      renderShell();
      const ta = $('.cm-composer textarea');
      if (ta) ta.focus();
      return;
    }
    if (action === 'cancel-reply') { state.replyingTo = null; renderComposer(); return; }
    if (action === 'send') { onSend(); return; }
    if (action === 'like') { onLike(t); return; }
    if (action === 'open-profile') { openProfileSheet(t.dataset.userId); return; }
    // Ações do menu / edição: o tile carrega o id do item e do pai.
    const tile = t.closest('[data-comment-id]');
    const id = tile?.dataset.commentId;
    const parentId = tile?.dataset.parentId || null;
    if (!id) return;
    if (action === 'edit') {
      const doc = findDoc(id, parentId);
      if (!doc) return;
      state.editing = { id, parentId };
      state.editDraft = String(doc.data.text || '');
      state.openMenu = null;
      renderList();
      const ta = mountEl.querySelector(`[data-edit-id="${CSS.escape(id)}"]`);
      if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
      return;
    }
    if (action === 'cancel-edit') { state.editing = null; renderList(); return; }
    if (action === 'save-edit') {
      const doc = findDoc(id, parentId);
      if (!doc) return;
      try {
        await editCommentText({ postId, commentId: id, parentId, text: state.editDraft });
        state.editing = null;
      } catch (err) {
        if (err?.code === 'permission-denied') toast('Você não pode editar este comentário.');
        else toast('Erro ao salvar edição.');
      }
      renderList();
      return;
    }
    if (action === 'delete') { state.openMenu = null; renderList(); onDelete(id, parentId); return; }
    if (action === 'hide' || action === 'restore') {
      state.openMenu = null;
      renderList();
      try { await setCommentHidden({ postId, commentId: id, parentId, hidden: action === 'hide' }); }
      catch { toast('Não foi possível moderar agora.'); }
      return;
    }
    if (action === 'report') { state.openMenu = null; renderList(); onReport(id, parentId); return; }
  });

  mountEl.addEventListener('input', (e) => {
    if (e.target.matches('.cm-composer textarea')) state.composerDraft = e.target.value;
    if (e.target.matches('[data-edit-id]')) state.editDraft = e.target.value;
  });

  document.addEventListener('click', function onDocClick(e) {
    if (state.destroyed) { document.removeEventListener('click', onDocClick); return; }
    if (state.openMenu && !e.target.closest('.cm-menu-wrap')) { state.openMenu = null; renderList(); }
  });

  // ── Boot ─────────────────────────────────────────────────────────────────
  (async () => {
    state.enabled = await commentsEnabled();
    renderShell();
    await subscribe();
    // Watchdog de staleness: se a aba está visível, online e sem snapshot há
    // 60 s, o stream travou em silêncio — re-assina e tenta uma leitura
    // pontual para recuperar a lista sem esperar o próximo snapshot.
    const watchdog = setInterval(() => {
      if (state.destroyed) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      if (isSnapshotStale(state.lastSnapshotAt)) {
        markStale();
        subscribe().catch(() => {});
        refreshListOnce();
      }
    }, 15000);
    state.unsubs.push(() => clearInterval(watchdog));
    // Volta de rede / aba visível com lista velha: re-assina na hora.
    const onNet = () => {
      if (state.destroyed) return;
      if (state.stale || isSnapshotStale(state.lastSnapshotAt)) {
        markStale();
        subscribe().catch(() => {});
      }
    };
    const onVisible = () => { if (typeof document !== 'undefined' && document.visibilityState === 'visible') onNet(); };
    if (typeof window !== 'undefined') {
      window.addEventListener('online', onNet);
      if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisible);
      state.unsubs.push(() => {
        window.removeEventListener('online', onNet);
        if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisible);
      });
    }
    const offAuth = await F.onUserChange(async (u) => {
      if (state.destroyed) return;
      state.user = u;
      if (u) {
        try { state.myXp = await F.getXpProfile(u.uid); } catch { state.myXp = null; }
        try { state.isAdmin = await checkIsAdmin(u.uid); } catch { state.isAdmin = false; }
        try {
          const offWatch = await F.watchXpProfile(u.uid, (d) => { if (!state.destroyed) { state.myXp = d; renderComposer(); } });
          state.unsubs.push(offWatch);
        } catch { /* sem perfil ao vivo */ }
      } else {
        state.myXp = null;
        state.isAdmin = false;
      }
      renderShell();
      renderList();
    });
    state.unsubs.push(offAuth);
  })().catch(() => { /* sem comentários: a matéria continua íntegra */ });

  return () => {
    state.destroyed = true;
    if (resubTimer) { clearTimeout(resubTimer); resubTimer = null; }
    state.unsubs.forEach((f) => { try { f(); } catch { /* ignora */ } });
    state.replySubs.forEach((f) => { try { f(); } catch { /* ignora */ } });
    state.likeSubs.forEach((f) => { try { f(); } catch { /* ignora */ } });
    state.authorSubs.forEach((f) => { try { f(); } catch { /* ignora */ } });
    stopNameCanvases();
    mountEl.innerHTML = '';
  };
}