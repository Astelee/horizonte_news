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

async function postXp(path, body) {
  // Sem sessão anterior nem carrega o SDK: não há usuário para creditar.
  if (!F.hasSessionHint()) return null;
  let user = null;
  try { user = await F.currentUser(); } catch { return null; }
  if (!user) return null;
  let token;
  try { token = await user.getIdToken(); } catch { return null; }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), XP_TIMEOUT_MS);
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

/** Check-in do dia (data local). Devolve o JSON do servidor ou null em falha/sem login. */
export async function doCheckin() {
  return postXp('/v1/xp/checkin', { date: todayLocalDate() });
}
