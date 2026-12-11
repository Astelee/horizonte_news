// Cliente de XP do portal — chama os endpoints /v1/xp/* do Worker (mesma origem).
// O XP é um plus: qualquer falha (sem login, rede, HTTP != 2xx, timeout) devolve null
// e nunca estoura erro na página. Nada aqui escreve no Firestore direto:
// a concessão, os multiplicadores e a deduplicação são responsabilidade do servidor.
import * as F from './firebase.js';

const XP_TIMEOUT_MS = 10000; // ~10s por chamada

/** Data local no formato 'yyyy-MM-dd' (a que o endpoint de check-in espera). */
export function todayLocalDate(now = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

async function postXp(path, body, timeoutMs = XP_TIMEOUT_MS) {
  // Sem sessão anterior nem carrega o SDK: não há usuário para creditar.
  if (!F.hasSessionHint()) return null;
  let user = null;
  try { user = await F.currentUser(); } catch { return null; }
  if (!user) return null;
  let token;
  try { token = await user.getIdToken(); } catch { return null; }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
      keepalive: true,
      signal: ctrl.signal,
    });
    if (!res.ok) return null;
    return await res.json().catch(() => null);
  } catch { return null; } finally { clearTimeout(timer); }
}

/** POST autenticado no Worker (mesma origem), com o token do Firebase.
 *  Reuso de postXp para chamadas que não são XP (ex.: /v1/notify/comment):
 *  o padrão é o mesmo — sem sessão, sem token, falha ou HTTP != 2xx devolve null. */
export const postWorker = postXp;

/** XP de leitura de uma matéria. Devolve o JSON do servidor ou null em falha/sem login. */
export async function awardRead(postId) {
  if (!postId) return null;
  return postXp('/v1/xp/read', { postId });
}

/** XP de compartilhamento de uma matéria (1x por post por usuário; o servidor dedupa). */
export async function awardShare(postId) {
  if (!postId) return null;
  return postXp('/v1/xp/share', { postId });
}

/** XP de comentário publicado (+20 XP, 1x por comentário/resposta; o servidor
 *  dedupa pelo livro-razão). commentId é SEMPRE o comentário-raiz; replyId
 *  só vai quando o item criado é uma resposta — mesmo contrato do app
 *  (XpService.recordComment → POST /v1/xp/comment). */
export async function awardComment(postId, commentId, replyId = null) {
  if (!postId || !commentId) return null;
  return postXp('/v1/xp/comment', { postId, commentId, ...(replyId ? { replyId } : {}) });
}

/** XP de curtida recebida (+5 XP ao AUTOR do comentário, não a quem curte;
 *  o servidor confere a curtida e dedupa). Mesmo contrato do app
 *  (XpService.likeComment → POST /v1/xp/like). */
export async function awardLike(postId, commentId, replyId = null) {
  if (!postId || !commentId) return null;
  return postXp('/v1/xp/like', { postId, commentId, ...(replyId ? { replyId } : {}) });
}

/** Check-in do dia (data local). Devolve o JSON do servidor ou null em falha/sem login. */
export async function doCheckin() {
  return postXp('/v1/xp/checkin', { date: todayLocalDate() }, 25000); // 1ª chamada de conta nova pode ser lenta
}

/** Heartbeat de tempo online (+2 XP por minuto completo, sem multiplicador).
 *  Fire-and-forget: o servidor mede o tempo pelo próprio relógio e desconta
 *  o que o app creditou no intervalo — o corpo é sempre vazio. */
export async function awardOnline() {
  return postXp('/v1/xp/online', {});
}

/** Resgate de recompensa de missão diária ({mission} ∈ articles | comments |
 *  shares | minutes). Devolve o JSON do servidor ou null em falha/sem login;
 *  o servidor responde credited:false com reason not_completed /
 *  already_claimed / already_credited quando não paga. */
export async function claimMissionReward(mission) {
  if (!mission) return null;
  return postXp('/v1/xp/mission/claim', { mission });
}