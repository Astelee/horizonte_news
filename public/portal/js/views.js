// Contagem de visualizações do portal — chama POST /v1/views do Worker (mesma origem).
// Anônima (sem login): o visitante é um id aleatório guardado no navegador.
// Qualquer falha devolve null e nunca estoura erro na página. O servidor dedupa
// (1 view por visitante por post a cada 24 h) e ignora robôs.

const VIEW_TIMEOUT_MS = 5000; // ~5s por chamada
const VISITOR_KEY = 'hn:visitor';
const VISITOR_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;

/** Id aleatório de visitante (UUID quando o navegador tem, senão sorteio local). */
export function newVisitorId() {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  } catch { /* cai no fallback */ }
  return `v${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}${Math.random().toString(36).slice(2, 10)}`;
}

/** Id anônimo do visitante, criado uma vez e guardado no navegador. Null se não der para ler/guardar. */
export function getVisitorId(storage = localStorage) {
  try {
    const cur = storage.getItem(VISITOR_KEY);
    if (cur && VISITOR_ID_RE.test(cur)) return cur;
    const id = newVisitorId();
    try { storage.setItem(VISITOR_KEY, id); } catch { /* modo privado */ }
    return id;
  } catch { return null; }
}

/** Registra uma visualização. Devolve o JSON do servidor ou null em falha. */
export async function recordView(postId) {
  if (!postId) return null;
  const visitorId = getVisitorId();
  if (!visitorId) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), VIEW_TIMEOUT_MS);
  try {
    const res = await fetch('/v1/views', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ postId, visitorId }),
      keepalive: true,
      signal: ctrl.signal,
    });
    if (!res.ok) return null;
    return await res.json().catch(() => null);
  } catch { return null; } finally { clearTimeout(timer); }
}

/** Uma vez por matéria por aba: a segunda abertura na mesma sessão não reenvia.
 *  Fire-and-forget — devolve null se já contou nesta sessão, senão o JSON do servidor ou null. */
export function recordViewOnce(postId, session = sessionStorage) {
  if (!postId) return Promise.resolve(null);
  try {
    if (session.getItem('hn:viewed:' + postId)) return Promise.resolve(null);
    try { session.setItem('hn:viewed:' + postId, '1'); } catch { /* modo privado */ }
  } catch { /* sessionStorage indisponível: conta mesmo assim */ }
  return recordView(postId);
}

/** Registra uma visita ao site. Devolve o JSON do servidor ou null em falha. */
export async function recordVisit() {
  const visitorId = getVisitorId();
  if (!visitorId) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), VIEW_TIMEOUT_MS);
  try {
    const res = await fetch('/v1/visit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visitorId }),
      keepalive: true,
      signal: ctrl.signal,
    });
    if (!res.ok) return null;
    return await res.json().catch(() => null);
  } catch { return null; } finally { clearTimeout(timer); }
}

/** Uma vez por sessão: a segunda entrada na mesma aba não reenvia.
 *  Fire-and-forget — devolve null se já contou nesta sessão, senão o JSON do servidor ou null. */
export function recordVisitOnce(session = sessionStorage) {
  try {
    if (session.getItem('hn:visited')) return Promise.resolve(null);
    try { session.setItem('hn:visited', '1'); } catch { /* modo privado */ }
  } catch { /* sessionStorage indisponível: conta mesmo assim */ }
  return recordVisit();
}
