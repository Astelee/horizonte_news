// Atendimento (chat de suporte) do portal — só o lado do usuário.
// Espelha lib/screens/support_chat_screen.dart, lib/services/support_chat_service.dart
// e lib/models/support_models.dart. Uma conversa por usuário:
// support_conversations/{uid} + messages/{id}. Quem envia grava a mensagem E o
// resumo da conversa no MESMO batch (as regras de firestore.rules exigem os dois
// juntos, com serverTimestamp, contador +1 e remetente = usuário autenticado).
// Mensagens são imutáveis (update: false). Atendentes usam o app — não há
// detecção de admin no portal. Push ao enviar: POST /v1/notify/support via
// postWorker, melhor esforço (a falha nunca quebra o envio).
import * as F from './firebase.js';
import { postWorker } from './xp.js';

/** Limite de caracteres por mensagem — igual a SupportChatService.maxTextLength. */
export const MAX_TEXT_LENGTH = 2000;
/** Tamanho da prévia guardada em lastMessageText (e em replyTo.text). */
export const PREVIEW_LENGTH = 200;
/** Intervalo mínimo entre dois envios do usuário (a regra recusa < 2 s). */
export const MIN_SEND_INTERVAL_MS = 2000;

/** Categorias do atendimento — iguais a SupportCategory.labels do app. */
export const SUPPORT_CATEGORIES = {
  app: 'Dúvida sobre o app',
  tecnico: 'Problema técnico',
  assinatura: 'Assinatura',
  informacao: 'Enviar informação',
  anunciar: 'Anunciar',
};

/** Normalização de busca — igual a SearchNormalizer.normalize (minúsculas, sem acento). */
export function normalizeSearch(input) {
  return String(input ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Timestamp do Firestore (ou Date/número) → Date, ou null quando ausente. */
function tsToDate(v) {
  if (v == null) return null;
  if (v instanceof Date) return v;
  if (typeof v === 'number' && Number.isFinite(v)) return new Date(v);
  if (typeof v.toDate === 'function') { try { return v.toDate(); } catch { return null; } }
  return null;
}

// ── Modelos puros (espelham support_models.dart) ────────────────────────────

/** Textos públicos do atendimento (support_config/public).
 *  `doc` pode ser null/ausente, o dado puro ou um snapshot com .data().
 *  Defaults iguais a SupportPublicConfig.empty. */
export function supportConfigFromDoc(doc) {
  const d = doc == null ? null : (typeof doc.data === 'function' ? doc.data() : doc);
  if (!d || typeof d !== 'object') {
    return { enabled: true, welcomeMessage: '', offHoursMessage: '', hoursEnabled: false, startMinutes: 540, endMinutes: 1080, days: [1, 2, 3, 4, 5], hidePreviewAgent: true };
  }
  const h = (d.hours && typeof d.hours === 'object') ? d.hours : {};
  const rawDays = Array.isArray(h.days)
    ? h.days.filter((n) => typeof n === 'number' && Number.isFinite(n)).map((n) => Math.trunc(n))
    : null;
  return {
    enabled: d.enabled !== false,
    welcomeMessage: typeof d.welcomeMessage === 'string' ? d.welcomeMessage : '',
    offHoursMessage: typeof d.offHoursMessage === 'string' ? d.offHoursMessage : '',
    hoursEnabled: h.enabled === true,
    startMinutes: typeof h.startMinutes === 'number' ? Math.trunc(h.startMinutes) : 540,
    endMinutes: typeof h.endMinutes === 'number' ? Math.trunc(h.endMinutes) : 1080,
    days: rawDays ?? [1, 2, 3, 4, 5],
    hidePreviewAgent: d.hidePreviewAgent !== false,
  };
}

/** true quando `now` está DENTRO do horário de atendimento.
 *  Sem horário configurado nunca considera "fora do horário" (igual ao app:
 *  SupportPublicConfig.isOutsideHours). Dia 1 = segunda ... 7 = domingo. */
export function isWithinHours(now, config) {
  const cfg = config || supportConfigFromDoc(null);
  if (!cfg.hoursEnabled) return true;
  const jsDay = now.getDay(); // 0 = domingo ... 6 = sábado
  const day = jsDay === 0 ? 7 : jsDay;
  if (!cfg.days.includes(day)) return false;
  const minutes = now.getHours() * 60 + now.getMinutes();
  return minutes >= cfg.startMinutes && minutes < cfg.endMinutes;
}

/** Mensagem do atendimento a partir de um snapshot do Firestore.
 *  `meta` (opcional) é doc.metadata; sem ele usa doc.metadata quando houver.
 *  pending vem de hasPendingWrites (mensagem ainda não confirmada). */
export function messageFromDoc(doc, meta = null) {
  const d = (doc && typeof doc.data === 'function') ? doc.data() : (doc?.data || {});
  const md = meta || doc?.metadata || null;
  const r = (d.replyTo && typeof d.replyTo === 'object') ? d.replyTo : null;
  const replyTo = (r && typeof r.id === 'string' && typeof r.text === 'string' && typeof r.senderRole === 'string')
    ? { id: r.id, text: r.text, senderRole: r.senderRole }
    : null;
  return {
    id: doc?.id ?? '',
    senderId: typeof d.senderId === 'string' ? d.senderId : '',
    senderRole: d.senderRole === 'agent' ? 'agent' : 'user',
    text: typeof d.text === 'string' ? d.text : '',
    createdAt: tsToDate(d.createdAt),
    replyTo,
    pending: md ? md.hasPendingWrites === true : false,
  };
}

/** Conversa do atendimento a partir de um snapshot (null quando não existe).
 *  Espelha SupportConversation.fromDoc, incluindo hidePreview = true sem o campo. */
export function conversationFromDoc(doc) {
  if (!doc || (typeof doc.exists === 'function' && !doc.exists())) return null;
  const d = (typeof doc.data === 'function' ? doc.data() : doc?.data) || {};
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.trunc(v) : 0);
  return {
    id: doc.id ?? '',
    userId: typeof d.userId === 'string' ? d.userId : (doc.id ?? ''),
    userName: typeof d.userName === 'string' ? d.userName : '',
    username: typeof d.username === 'string' ? d.username : '',
    photoUrl: typeof d.photoUrl === 'string' ? d.photoUrl : null,
    category: typeof d.category === 'string' ? d.category : null,
    status: typeof d.status === 'string' ? d.status : 'open',
    pinned: d.pinned === true,
    blocked: d.blocked === true,
    awaitingReply: d.awaitingReply === true,
    unreadUser: num(d.unreadUser),
    unreadAgent: num(d.unreadAgent),
    lastMessageText: typeof d.lastMessageText === 'string' ? d.lastMessageText : '',
    lastMessageSenderRole: typeof d.lastMessageSenderRole === 'string' ? d.lastMessageSenderRole : '',
    lastMessageAt: tsToDate(d.lastMessageAt),
    lastActivityAt: tsToDate(d.lastActivityAt),
    userReadAt: tsToDate(d.userReadAt),
    agentReadAt: tsToDate(d.agentReadAt),
    userClearedAt: tsToDate(d.userClearedAt),
    agentClearedAt: tsToDate(d.agentClearedAt),
    hidePreview: d.hidePreview !== false,
  };
}

// ── Validação e payloads do batch (lado usuário, campos exatos do app) ──────

/** Limpa o texto (trim) e valida: vazio → erro; acima do limite do app → erro. */
export function cleanMessageText(text, maxLen = MAX_TEXT_LENGTH) {
  const clean = String(text ?? '').trim();
  if (!clean) { const e = new Error('Mensagem vazia.'); e.code = 'empty-text'; throw e; }
  if (clean.length > maxLen) {
    const e = new Error(`Mensagem acima de ${maxLen} caracteres.`);
    e.code = 'text-too-long';
    throw e;
  }
  return clean;
}

/** Campos de perfil copiados para a conversa — igual a _profileFields do app
 *  (nome ≤ 80, username ≤ 40, foto ≤ 600 ou null). */
export function supportProfileFields(profile) {
  const name = String(profile?.userName ?? '').slice(0, 80);
  const username = String(profile?.username ?? '').slice(0, 40);
  const photo = profile?.photoUrl;
  return {
    userName: name,
    username,
    usernameLower: normalizeSearch(username),
    searchName: normalizeSearch(name),
    photoUrl: (typeof photo === 'string' && photo.length <= 600) ? photo : null,
  };
}

/** Perfil do remetente (lado usuário) — igual a _senderProfile do app:
 *  displayName, senão username, senão o prefixo do e-mail, senão 'Usuário'. */
export function buildSupportProfile(user, xp = null) {
  const username = String(xp?.username ?? '').trim();
  let name = String(user?.displayName ?? '').trim();
  if (!name) name = username || String(user?.email ?? '').split('@')[0] || '';
  if (!name) name = 'Usuário';
  const photo = xp?.photoUrl;
  return {
    userId: user?.uid ?? '',
    userName: name,
    username,
    photoUrl: (typeof photo === 'string' && photo) ? photo : null,
  };
}

/** Campos do set da mensagem — conjunto exato aceito por validSupportMessage
 *  (senderId, senderRole, text, createdAt, replyTo opcional).
 *  `text` já deve vir limpo por cleanMessageText. */
export function userMessageFields({ uid, text, replyTo = null }) {
  const f = {
    senderId: uid,
    senderRole: 'user',
    text,
    createdAt: 'serverTimestamp',
  };
  if (replyTo) {
    f.replyTo = {
      id: replyTo.id,
      text: String(replyTo.text ?? '').slice(0, PREVIEW_LENGTH),
      senderRole: replyTo.senderRole,
    };
  }
  return f;
}

/** Campos do set (conversa nova) ou do update (conversa existente) da conversa,
 *  lado usuário — iguais aos dois ramos de sendMessage do app.
 *  `now` é o marcador de serverTimestamp ('serverTimestamp' por padrão, trocado
 *  pelo valor real em realizePayload). `category` só vai quando informada
 *  (primeira mensagem, sem categoria salva). No update, unreadAgent é o
 *  incremento +1 que validUserSend exige (marcador { __increment: 1 }). */
export function userConversationFields({ profile, preview, messageId, now = 'serverTimestamp', category = null, exists = false }) {
  const prev = String(preview ?? '').slice(0, PREVIEW_LENGTH);
  if (!exists) {
    const f = {
      userId: profile.userId,
      ...supportProfileFields(profile),
      hidePreview: true,
      status: 'open',
      pinned: false,
      blocked: false,
      awaitingReply: true,
      unreadUser: 0,
      unreadAgent: 1,
      lastMessageText: prev,
      lastMessageSenderRole: 'user',
      lastMessageAt: now,
      lastMessageId: messageId,
      lastActivityAt: now,
      lastUserSendAt: now,
      createdAt: now,
    };
    if (category) f.category = category;
    return f;
  }
  const f = {
    ...supportProfileFields(profile),
    hidePreview: true,
    status: 'open',
    awaitingReply: true,
    unreadAgent: { __increment: 1 },
    lastMessageText: prev,
    lastMessageSenderRole: 'user',
    lastMessageAt: now,
    lastMessageId: messageId,
    lastActivityAt: now,
    lastUserSendAt: now,
  };
  if (category) f.category = category;
  return f;
}

/** Troca os marcadores do payload puro pelos valores reais do SDK
 *  ('serverTimestamp' → serverTimestamp(), { __increment: n } → increment(n)).
 *  Mesmo padrão de realPayload em comments.js. */
export function realizePayload(p, fsM) {
  const out = {};
  for (const [k, v] of Object.entries(p)) {
    if (v === 'serverTimestamp') out[k] = fsM.serverTimestamp();
    else if (v && typeof v === 'object' && '__increment' in v) out[k] = fsM.increment(v.__increment);
    else out[k] = v;
  }
  return out;
}

// ── Acesso ao Firestore (via sdkHandles(), como comments.js) ────────────────

let sdkCache = null;
async function sdk() {
  if (!sdkCache) sdkCache = await F.sdkHandles();
  return sdkCache;
}
const convRef = (fsM, db, uid) => fsM.doc(db, 'support_conversations', uid);
const msgsRef = (fsM, db, uid) => fsM.collection(db, 'support_conversations', uid, 'messages');

/** Observa a conversa (doc). cb recebe conversationFromDoc ou null. Devolve o unsubscribe. */
export async function watchConversation(uid, cb) {
  const { db, fsM } = await sdk();
  return fsM.onSnapshot(convRef(fsM, db, uid), (snap) => cb(conversationFromDoc(snap)), () => {});
}

/** Observa as mensagens em tempo real (createdAt asc, com metadados para o
 *  pending). `after` (Date, ex.: userClearedAt) filtra client-side as
 *  mensagens anteriores — pendentes (sem createdAt) sempre passam, pois são
 *  mais recentes que a limpeza. Devolve o unsubscribe. */
export async function watchMessages(uid, cb, { after = null } = {}) {
  const { db, fsM } = await sdk();
  const q = fsM.query(msgsRef(fsM, db, uid), fsM.orderBy('createdAt', 'asc'));
  return fsM.onSnapshot(q, { includeMetadataChanges: true }, (snap) => {
    const list = snap.docs.map((d) => messageFromDoc(d)).filter((m) => {
      if (!after || !m.createdAt) return true;
      return m.createdAt.getTime() > after.getTime();
    });
    cb(list);
  }, () => {});
}

/** Observa os textos públicos do atendimento (support_config/public). */
export async function watchPublicConfig(cb) {
  const { db, fsM } = await sdk();
  return fsM.onSnapshot(fsM.doc(db, 'support_config', 'public'),
    (snap) => cb(supportConfigFromDoc(snap.exists() ? snap.data() : null)), () => {});
}

/** Envia (ou reenvia) uma mensagem do usuário, no MESMO batch que o app:
 *  set da mensagem + set/update da conversa. messageId é gerado antes via
 *  doc().id; em retry, passe o mesmo messageId — se a mensagem já chegou ao
 *  servidor, nada é regravado (devolve { messageId, alreadySent: true }).
 *  Depois do commit, dispara o push POST /v1/notify/support sem aguardar
 *  (melhor esforço). Em erro de gravação, o erro carrega .messageId para o
 *  retry. Devolve { messageId }. */
export async function sendSupportMessage({ uid, profile, text, category = null, replyTo = null, messageId = null }) {
  const { db, fsM, auth } = await sdk();
  const user = auth.currentUser;
  if (!user || user.uid !== uid) {
    const e = new Error('Faça login para enviar mensagens.');
    e.code = 'login-required';
    throw e;
  }
  const clean = cleanMessageText(text);
  const conv = convRef(fsM, db, uid);
  const msg = messageId
    ? fsM.doc(db, 'support_conversations', uid, 'messages', messageId)
    : fsM.doc(msgsRef(fsM, db, uid));
  const id = msg.id;
  if (messageId) {
    try {
      const existing = await fsM.getDoc(msg);
      if (existing.exists()) return { messageId: id, alreadySent: true };
    } catch (e) {
      if (e?.code !== 'unavailable') throw e;
    }
  }
  const convSnap = await fsM.getDoc(conv);
  const exists = convSnap.exists();
  const preview = clean.slice(0, PREVIEW_LENGTH);
  const batch = fsM.writeBatch(db);
  batch.set(msg, realizePayload(userMessageFields({ uid, text: clean, replyTo }), fsM));
  const convFields = userConversationFields({ profile, preview, messageId: id, category, exists });
  if (exists) batch.update(conv, realizePayload(convFields, fsM));
  else batch.set(conv, realizePayload(convFields, fsM));
  try {
    await batch.commit();
  } catch (e) {
    e.messageId = id;
    throw e;
  }
  // Push para a equipe — melhor esforço, nunca quebra o envio (igual ao app,
  // que dispara _pushAfterSend sem aguardar).
  try { postWorker('/v1/notify/support', { conversationId: uid, messageId: id }).catch(() => {}); } catch { /* ignora */ }
  return { messageId: id };
}

/** Marca como lidas as mensagens do atendente (unreadUser 0 + userReadAt).
 *  Melhor esforço, igual ao app (markRead engole o erro). */
export async function markSupportRead(uid) {
  try {
    const { db, fsM } = await sdk();
    await fsM.updateDoc(convRef(fsM, db, uid), { unreadUser: 0, userReadAt: fsM.serverTimestamp() });
  } catch { /* ignora */ }
}

/** "Limpar conversa": esconde o histórico só para o usuário (nada é apagado;
 *  a equipe mantém tudo). Igual a clearForUser do app. */
export async function clearSupportForUser(uid) {
  const { db, fsM } = await sdk();
  await fsM.updateDoc(convRef(fsM, db, uid), { userClearedAt: fsM.serverTimestamp(), unreadUser: 0 });
}

// ── CSS ─────────────────────────────────────────────────────────────────────

export const SUPPORT_CSS = `
.sup{font-family:inherit;color:#fff}
.sup-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:4px 2px 10px}
.sup-head h2{margin:0;font-size:18px;font-weight:800}
.sup-clear{background:none;border:1px solid #333;color:#aaa;border-radius:999px;padding:6px 12px;font-size:12px;cursor:pointer}
.sup-clear:hover{color:#fff;border-color:#FF6B00}
.sup-catbar{display:flex;gap:6px;overflow-x:auto;padding:2px 2px 10px;scrollbar-width:none}
.sup-chip{flex:0 0 auto;background:#1A1A1A;color:#fff;border:1px solid #333;border-radius:999px;padding:7px 12px;font-size:12px;font-weight:600;cursor:pointer;white-space:nowrap}
.sup-chip[aria-pressed="true"]{background:#FF6B00;border-color:#FF6B00;color:#000}
.sup-note{margin:0 2px 10px;padding:12px;border:1px solid #FF6B00;border-radius:12px;background:rgba(255,107,0,.08);font-size:13px;line-height:1.35}
.sup-note-muted{border-color:#333;background:#1A1A1A;color:#aaa}
.sup-list{display:flex;flex-direction:column;gap:3px;min-height:120px;padding-bottom:8px}
.sup-day{align-self:center;background:#1A1A1A;color:#aaa;border-radius:12px;padding:4px 12px;font-size:11px;font-weight:600;margin:10px 0 4px}
.sup-msg{display:flex;flex-direction:column;max-width:82%}
.sup-msg[data-mine="true"]{align-self:flex-end;align-items:flex-end}
.sup-msg[data-mine="false"]{align-self:flex-start;align-items:flex-start}
.sup-label{display:flex;align-items:center;gap:6px;margin:4px 4px 3px;font-size:11.5px;font-weight:700;color:#FF6B00}
.sup-team{background:#FF6B00;color:#fff;border-radius:6px;padding:2px 6px;font-size:9px;font-weight:900;letter-spacing:.6px}
.sup-bubble{padding:10px 13px;border-radius:16px;font-size:15px;line-height:1.4;white-space:pre-wrap;overflow-wrap:anywhere;cursor:pointer}
.sup-msg[data-mine="true"] .sup-bubble{background:#FF6B00;color:#000;border-bottom-right-radius:6px}
.sup-msg[data-mine="false"] .sup-bubble{background:#1A1A1A;color:#fff;border-bottom-left-radius:6px}
.sup-msg[data-failed="true"] .sup-bubble{background:rgba(229,57,53,.25);color:#fff}
.sup-quote{margin:0 0 6px;padding:6px 8px;border-left:3px solid rgba(255,255,255,.5);border-radius:4px;font-size:12px;opacity:.85;white-space:pre-wrap;overflow-wrap:anywhere}
.sup-msg[data-mine="true"] .sup-quote{border-left-color:rgba(0,0,0,.45)}
.sup-meta{display:flex;gap:6px;align-items:center;margin-top:3px;padding:0 4px;font-size:11px;color:#aaa}
.sup-retry{background:none;border:none;color:#FF6B00;font-size:11px;font-weight:700;cursor:pointer;padding:0}
.sup-empty{text-align:center;color:#aaa;font-size:13px;padding:32px 16px}
.sup-login{text-align:center;color:#aaa;font-size:14px;padding:32px 16px;line-height:1.5}
.sup-login a{color:#FF6B00;font-weight:700}
.sup-replybar{display:flex;align-items:center;gap:8px;background:#1A1A1A;border:1px solid #333;border-radius:12px;padding:8px 10px;margin-bottom:8px;font-size:12px;color:#aaa}
.sup-replybar b{color:#FF6B00}
.sup-replybar span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sup-replybar button{background:none;border:none;color:#aaa;font-size:16px;cursor:pointer}
.sup-composer{display:flex;gap:6px;align-items:flex-end;padding:6px 0 2px}
.sup-input{flex:1;background:#1A1A1A;color:#fff;border:none;border-radius:22px;padding:10px 14px;font-size:15px;font-family:inherit;resize:none;min-height:42px;max-height:130px}
.sup-input:focus{outline:2px solid #FF6B00}
.sup-count{align-self:center;font-size:11px;color:#aaa;white-space:nowrap}
.sup-send{background:#FF6B00;color:#000;border:none;border-radius:50%;width:42px;height:42px;font-size:18px;cursor:pointer;flex:0 0 auto}
.sup-send:disabled{background:#1A1A1A;color:#777;cursor:default}
.sup-blocked{text-align:center;color:#aaa;font-size:13px;padding:16px}
.sup-status{text-align:center;font-size:12px;color:#FF6B00;min-height:16px;padding:4px 0}
.sup-sheet{position:fixed;left:0;right:0;bottom:0;z-index:60;background:#1A1A1A;border-top:1px solid #333;border-radius:18px 18px 0 0;padding:10px 12px calc(12px + env(safe-area-inset-bottom))}
.sup-sheet-backdrop{position:fixed;inset:0;z-index:59;background:rgba(0,0,0,.5)}
.sup-sheet-btn{display:block;width:100%;text-align:left;background:none;border:none;color:#fff;font-size:15px;padding:13px 10px;cursor:pointer;border-radius:10px}
.sup-sheet-btn:hover{background:#262626}
.sup-sheet-btn.danger{color:#E53935}
`;

function injectSupportCss() {
  if (typeof document === 'undefined' || document.getElementById('support-css')) return;
  const style = document.createElement('style');
  style.id = 'support-css';
  style.textContent = SUPPORT_CSS;
  document.head.appendChild(style);
}

// ── Página ──────────────────────────────────────────────────────────────────

/** Monta a página de atendimento dentro de `host` (lado do usuário, igual à
 *  tela do app sem o modo atendente). Exige login: sem usuário, mostra o
 *  convite para entrar. Devolve a função de cleanup (cancela os listeners). */
export function mountSupportPage(host) {
  if (!host || typeof document === 'undefined') return () => {};
  injectSupportCss();
  const state = {
    user: null, profile: null,
    config: supportConfigFromDoc(null),
    conv: null, convLoaded: false,
    messages: [], messagesLoaded: false,
    failed: [], replyTo: null, category: null,
    sending: false, status: '', lastSendAt: 0,
    localClearedAt: null, subscribedBoundary: undefined, msgGen: 0,
    showOffHours: false, markingRead: false,
    destroyed: false, unsubs: [],
  };
  const $ = (sel) => host.querySelector(sel);
  const uid = () => state.user?.uid ?? '';

  // ── Render ──

  function dayLabel(d) {
    const now = new Date();
    const startOf = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const diff = Math.round((startOf(now) - startOf(d)) / 86400000);
    if (diff === 0) return 'Hoje';
    if (diff === 1) return 'Ontem';
    const p = (n) => String(n).padStart(2, '0');
    return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
  }
  const hm = (d) => { const p = (n) => String(n).padStart(2, '0'); return `${p(d.getHours())}:${p(d.getMinutes())}`; };
  const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

  function statusFor(m) {
    if (m.failed) return 'Falha ao enviar';
    if (m.pending) return 'Enviando';
    const readAt = state.conv?.agentReadAt;
    if (readAt && m.createdAt && m.createdAt.getTime() <= readAt.getTime()) return 'Lida';
    return 'Enviada';
  }

  function renderShell() {
    if (state.destroyed) return;
    if (!host.querySelector('.sup')) {
      host.innerHTML = `<section class="sup" aria-label="Atendimento">
        <div class="sup-head"><h2>Atendimento</h2>
          <button type="button" class="sup-clear" data-action="clear" hidden>Limpar conversa</button>
        </div>
        <div class="sup-catbar" hidden></div>
        <div class="sup-list"></div>
        <div class="sup-replybar" hidden></div>
        <div class="sup-composer-wrap"></div>
        <div class="sup-status" role="status" aria-live="polite"></div>
      </section>`;
      renderComposer();
    }
    renderCategoryBar();
    renderList();
    renderComposer();
    renderStatus();
  }

  function renderCategoryBar() {
    const bar = $('.sup-catbar');
    if (!bar) return;
    const show = state.convLoaded && state.messages.length === 0 && state.failed.length === 0
      && !state.conv?.category && state.config.enabled && !state.conv?.blocked;
    bar.hidden = !show;
    if (!show) { bar.innerHTML = ''; return; }
    bar.innerHTML = Object.entries(SUPPORT_CATEGORIES).map(([k, label]) =>
      `<button type="button" class="sup-chip" data-action="category" data-category="${esc(k)}" aria-pressed="${state.category === k}">${esc(label)}</button>`).join('');
  }

  function renderList() {
    const el = $('.sup-list');
    if (!el) return;
    const clearBtn = $('.sup-clear');
    if (clearBtn) clearBtn.hidden = !(state.conv && (state.messages.length > 0 || state.failed.length > 0));
    const all = [...state.failed, ...state.messages];
    const welcome = state.config.welcomeMessage.trim();
    const offHours = !isWithinHours(new Date(), state.config) && state.config.offHoursMessage.trim();
    let html = '';
    if (offHours) html += `<p class="sup-note">${esc(state.config.offHoursMessage.trim())}</p>`;
    if (all.length === 0 && welcome) {
      html += `<p class="sup-note">${esc(welcome)}</p>`;
    } else if (all.length === 0) {
      html += state.messagesLoaded
        ? '<p class="sup-empty">Escreva sua mensagem para a equipe Horizonte News.</p>'
        : '<p class="sup-empty">Carregando conversa…</p>';
    }
    let prev = null;
    for (const m of all) {
      const mine = m.senderRole !== 'agent';
      if (m.createdAt && (!prev?.createdAt || !sameDay(m.createdAt, prev.createdAt))) {
        html += `<div class="sup-day">${esc(dayLabel(m.createdAt))}</div>`;
      }
      const showLabel = !mine && (!prev || prev.senderRole !== m.senderRole || prev.senderId !== m.senderId);
      const label = showLabel
        ? `<div class="sup-label"><span class="sup-team">EQUIPE</span>Atendimento Horizonte News</div>` : '';
      const quote = m.replyTo
        ? `<div class="sup-quote">${esc(m.replyTo.senderRole === 'agent' ? 'Atendimento' : 'Você')}: ${esc(m.replyTo.text)}</div>` : '';
      const meta = mine
        ? `<div class="sup-meta"><span>${m.createdAt ? esc(hm(m.createdAt)) : ''}</span><span>${esc(statusFor(m))}</span>${m.failed ? `<button type="button" class="sup-retry" data-action="retry" data-id="${esc(m.id)}">Tentar de novo</button>` : ''}</div>`
        : `<div class="sup-meta"><span>${m.createdAt ? esc(hm(m.createdAt)) : ''}</span></div>`;
      html += `<div class="sup-msg" data-mine="${mine}" data-failed="${!!m.failed}" data-id="${esc(m.id)}">${label}<div class="sup-bubble" data-action="message" data-id="${esc(m.id)}">${quote}${esc(m.text)}</div>${meta}</div>`;
      prev = m;
    }
    el.innerHTML = html;
    maybeMarkRead();
  }

  function renderComposer() {
    const wrap = $('.sup-composer-wrap');
    if (!wrap) return;
    const replyBar = $('.sup-replybar');
    if (replyBar) {
      if (state.replyTo) {
        replyBar.hidden = false;
        replyBar.innerHTML = `<b>Respondendo</b><span>${esc(state.replyTo.text)}</span><button type="button" data-action="cancel-reply" aria-label="Cancelar resposta">✕</button>`;
      } else { replyBar.hidden = true; replyBar.innerHTML = ''; }
    }
    if (!state.config.enabled) {
      wrap.innerHTML = '<p class="sup-blocked">O atendimento está temporariamente indisponível.</p>';
      return;
    }
    if (state.conv?.blocked) {
      wrap.innerHTML = '<p class="sup-blocked">O envio de mensagens ao atendimento está indisponível para esta conta.</p>';
      return;
    }
    const ta = wrap.querySelector('.sup-input');
    const draft = ta ? ta.value : '';
    const hadFocus = document.activeElement === ta;
    wrap.innerHTML = `<div class="sup-composer">
      <textarea class="sup-input" rows="1" maxlength="${MAX_TEXT_LENGTH}" placeholder="Escreva sua mensagem" aria-label="Escreva sua mensagem">${esc(draft)}</textarea>
      <span class="sup-count">${draft.length}/${MAX_TEXT_LENGTH}</span>
      <button type="button" class="sup-send" data-action="send" aria-label="Enviar" ${!draft.trim() || state.sending || !state.convLoaded ? 'disabled' : ''}>➤</button>
    </div>`;
    const next = wrap.querySelector('.sup-input');
    if (next) {
      next.addEventListener('input', () => {
        const c = wrap.querySelector('.sup-count');
        if (c) c.textContent = `${next.value.length}/${MAX_TEXT_LENGTH}`;
        const btn = wrap.querySelector('.sup-send');
        if (btn) btn.disabled = !next.value.trim() || state.sending || !state.convLoaded;
      });
      next.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); doSend(); }
      });
      if (hadFocus) { next.focus(); next.setSelectionRange(next.value.length, next.value.length); }
    }
  }

  function renderStatus() {
    const el = $('.sup-status');
    if (el) el.textContent = state.status;
  }
  function setStatus(text) { state.status = text; renderStatus(); }

  function renderLoginInvite() {
    host.innerHTML = `<section class="sup"><p class="sup-login">Para falar com o atendimento, <a href="/entrar" data-link>entre na sua conta</a>.</p></section>`;
  }

  // ── Ações ──

  async function doSend(retryMsg = null) {
    if (state.destroyed || state.sending) return;
    const ta = $('.sup-input');
    const text = retryMsg ? retryMsg.text : (ta?.value ?? '');
    let clean;
    try { clean = cleanMessageText(text); } catch (e) { setStatus(e.message); return; }
    const now = Date.now();
    if (!retryMsg && now - state.lastSendAt < MIN_SEND_INTERVAL_MS) {
      setStatus('Aguarde um instante para enviar outra mensagem.');
      return;
    }
    if (!state.config.enabled || state.conv?.blocked) return;
    state.sending = true;
    setStatus('');
    renderComposer();
    const category = !state.conv?.category ? state.category : null;
    const replyTo = retryMsg?.replyTo ?? state.replyTo;
    const messageId = retryMsg?.id ?? null;
    if (!retryMsg && ta) ta.value = '';
    try {
      await sendSupportMessage({
        uid: uid(), profile: state.profile, text: clean, category, replyTo, messageId,
      });
      state.lastSendAt = Date.now();
      if (retryMsg) state.failed = state.failed.filter((m) => m.id !== retryMsg.id);
      if (!retryMsg) state.replyTo = null;
      setStatus('');
    } catch (e) {
      const failed = {
        id: e.messageId || messageId || `local-${Date.now()}`,
        senderId: uid(), senderRole: 'user', text: clean,
        createdAt: null, replyTo: replyTo || null, pending: false, failed: true,
      };
      if (!state.failed.some((m) => m.id === failed.id)) state.failed.push(failed);
      setStatus('Falha ao enviar a mensagem. Toque nela para tentar de novo.');
    } finally {
      state.sending = false;
      renderShell();
      const next = $('.sup-input');
      if (next && !retryMsg) next.focus();
    }
  }

  function openMessageActions(msg) {
    closeSheet();
    const backdrop = document.createElement('div');
    backdrop.className = 'sup-sheet-backdrop';
    backdrop.addEventListener('click', closeSheet);
    const sheet = document.createElement('div');
    sheet.className = 'sup-sheet';
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-label', 'Ações da mensagem');
    let buttons = '';
    if (msg.failed) {
      buttons += `<button type="button" class="sup-sheet-btn" data-sheet="retry">Tentar enviar de novo</button>`;
      buttons += `<button type="button" class="sup-sheet-btn danger" data-sheet="discard">Descartar</button>`;
    } else if (!msg.pending) {
      buttons += `<button type="button" class="sup-sheet-btn" data-sheet="reply">Responder</button>`;
    }
    buttons += `<button type="button" class="sup-sheet-btn" data-sheet="copy">Copiar mensagem</button>`;
    sheet.innerHTML = buttons;
    sheet.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-sheet]');
      if (!btn) return;
      const action = btn.dataset.sheet;
      closeSheet();
      if (action === 'reply') {
        state.replyTo = { id: msg.id, text: String(msg.text).slice(0, PREVIEW_LENGTH), senderRole: msg.senderRole };
        renderShell();
        $('.sup-input')?.focus();
      } else if (action === 'copy') {
        try {
          if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(msg.text);
          else throw new Error('sem clipboard');
          setStatus('Mensagem copiada');
        } catch {
          const tmp = document.createElement('textarea');
          tmp.value = msg.text;
          document.body.appendChild(tmp);
          tmp.select();
          try { document.execCommand('copy'); setStatus('Mensagem copiada'); } catch { setStatus('Não foi possível copiar.'); }
          tmp.remove();
        }
      } else if (action === 'retry') {
        doSend(msg);
      } else if (action === 'discard') {
        state.failed = state.failed.filter((m) => m.id !== msg.id);
        renderShell();
      }
    });
    document.body.append(backdrop, sheet);
    state.sheetEls = [backdrop, sheet];
  }
  function closeSheet() {
    if (state.sheetEls) { state.sheetEls.forEach((el) => el.remove()); state.sheetEls = null; }
  }

  async function doClear() {
    if (!state.conv) return;
    const ok = window.confirm(
      'Limpar conversa?\n\nAs mensagens anteriores somem só para você. A equipe Horizonte News continua com o histórico. Se você escrever de novo, o atendimento é reaberto.');
    if (!ok) return;
    state.localClearedAt = new Date();
    resubscribeMessages();
    renderShell();
    try {
      await clearSupportForUser(uid());
      setStatus('Conversa limpa');
    } catch {
      state.localClearedAt = null;
      resubscribeMessages();
      setStatus('Não foi possível limpar a conversa.');
      renderShell();
    }
  }

  function maybeMarkRead() {
    const conv = state.conv;
    if (!conv || state.markingRead || !state.messagesLoaded) return;
    if (conv.unreadUser <= 0) return;
    if (!state.messages.some((m) => m.senderRole === 'agent')) return;
    state.markingRead = true;
    markSupportRead(uid()).finally(() => { state.markingRead = false; });
  }

  // ── Assinaturas ──

  function boundary() {
    return state.conv?.userClearedAt || state.localClearedAt || null;
  }

  function resubscribeMessages() {
    const b = boundary();
    if (state.msgUnsub && b?.getTime() === state.subscribedBoundary) return;
    const gen = ++state.msgGen;
    state.msgUnsub?.();
    state.msgUnsub = null;
    state.subscribedBoundary = b?.getTime();
    watchMessages(uid(), (list) => {
      if (state.destroyed) return;
      state.messages = list;
      state.messagesLoaded = true;
      renderShell();
    }, { after: b }).then((unsub) => {
      if (state.destroyed || gen !== state.msgGen) { unsub(); return; }
      state.msgUnsub = unsub;
      state.unsubs.push(unsub);
    }).catch(() => {});
  }

  function subscribeAll() {
    watchConversation(uid(), (conv) => {
      if (state.destroyed) return;
      state.conv = conv;
      state.convLoaded = true;
      // A limpeza do servidor vale mais que a local (que era provisória).
      if (conv?.userClearedAt) state.localClearedAt = null;
      resubscribeMessages();
      renderShell();
    }).then((u) => { if (!state.destroyed) state.unsubs.push(u); }).catch(() => {});
    watchPublicConfig((cfg) => {
      if (state.destroyed) return;
      state.config = cfg;
      renderShell();
    }).then((u) => { if (!state.destroyed) state.unsubs.push(u); }).catch(() => {});
  }

  host.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (!el || !host.contains(el)) return;
    const action = el.dataset.action;
    if (action === 'send') doSend();
    else if (action === 'clear') doClear();
    else if (action === 'category') {
      const k = el.dataset.category;
      state.category = state.category === k ? null : k;
      renderCategoryBar();
    } else if (action === 'cancel-reply') {
      state.replyTo = null;
      renderShell();
    } else if (action === 'retry') {
      const msg = state.failed.find((m) => m.id === el.dataset.id);
      if (msg) doSend(msg);
    } else if (action === 'message') {
      const id = el.dataset.id;
      const msg = state.failed.find((m) => m.id === id)
        || state.messages.find((m) => m.id === id);
      if (msg) openMessageActions(msg);
    }
  });

  // ── Início ──

  F.currentUser().then(async (user) => {
    if (state.destroyed) return;
    if (!user) { renderLoginInvite(); return; }
    state.user = user;
    try {
      const xp = await F.getXpProfile(user.uid);
      state.profile = buildSupportProfile(user, xp);
    } catch {
      state.profile = buildSupportProfile(user, null);
    }
    if (state.destroyed) return;
    renderShell();
    subscribeAll();
    // Troca de conta com o chat aberto: volta para o convite de login.
    try {
      const unsub = await F.onUserChange((u) => {
        if (state.destroyed) return;
        if (!u || u.uid !== uid()) {
          state.unsubs.forEach((f) => { try { f(); } catch { /* ignora */ } });
          state.unsubs = [];
          state.user = null;
          renderLoginInvite();
        }
      });
      if (typeof unsub === 'function') state.unsubs.push(unsub);
    } catch { /* ignora */ }
  }).catch(() => { if (!state.destroyed) renderLoginInvite(); });

  return () => {
    state.destroyed = true;
    closeSheet();
    state.unsubs.forEach((f) => { try { f(); } catch { /* ignora */ } });
    state.unsubs = [];
  };
}
