// Notificações do portal — espelha lib/screens/notifications_screen.dart,
// lib/models/notification_model.dart e lib/services/app_notification_service.dart.
//
// Reutiliza a coleção EXISTENTE do app (`notifications`), sem coleção paralela:
// o app grava reply_{post}_{resposta} / like_{post}_{item}_{ator} quando alguém
// responde ou curte um comentário (comments.js faz o mesmo no portal); aqui só
// LEMOS e marcamos como lido. As regras em firestore.rules já garantem: só o
// dono lê as próprias, e update só pode mexer em `read` (validNotificationMarkRead).
// Nada aqui cria notificações nem escreve XP.
//
// Adaptações documentadas em relação ao app:
//  - O sino do app soma não-lidas + atendimento (SupportProvider); o sino do
//    portal faz o mesmo (watchUnreadCount + watchSupportUnread).
//  - O app abre a matéria buscando o post pelo Worker; o portal navega para
//    /materia/{postId}?c={commentId}&r={replyId} e o deep-link de comments.js
//    expande e destaca o comentário.
//  - O app usa AppAvatar (com aura de nível); a notificação não carrega o nível
//    do autor, então o tile usa foto ou iniciais, sem aura.
//  - O selo de curtida do app usa emergencyRed (#E53935); o portal não tem
//    variável para esse vermelho, então o literal é usado só no selo.
//  - A linha do atendimento leva para /atendimento — rota da Etapa 5 que ainda
//    não existe no portal (módulo do chat de atendimento); o link já aponta
//    para ela.
import { esc } from './render.js';
import * as F from './firebase.js';

export const NOTIFICATIONS_LIMIT = 100; // igual ao app (limit 100 na lista)
export const NOTIFICATIONS_COLLECTION = 'notifications';
export const SUPPORT_CONVERSATIONS_COLLECTION = 'support_conversations';

// ── Helpers puros (testáveis em Node) ───────────────────────────────────────

/** Timestamp do Firestore (ou Date/número/string) → milissegundos. null
 *  (serverTimestamp ainda pendente) vale como `fallback`, igual ao app
 *  (AppNotificationModel.fromDoc usa DateTime.now() sem createdAt). */
function toMs(v, fallback) {
  if (v == null) return fallback;
  if (typeof v?.toDate === 'function') { const t = v.toDate().getTime(); return Number.isFinite(t) ? t : fallback; }
  if (v instanceof Date) return v.getTime();
  if (typeof v === 'number') return v;
  const t = Date.parse(String(v));
  return Number.isFinite(t) ? t : fallback;
}

/** Mesmo formato do app (_timeAgo em _NotificationTile): 'agora', 'Nmin',
 *  'Nh', 'Nd', 'DD/MM' (sem ano). Aceita Date, número (ms), Timestamp do
 *  Firestore ou null (vale como "agora"). */
export function timeAgo(date, now = new Date()) {
  const nowMs = toMs(now, Date.now());
  const ms = toMs(date, nowMs);
  const diff = Math.max(0, nowMs - ms);
  if (diff < 60_000) return 'agora';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}min`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h`;
  if (diff < 7 * 86_400_000) return `${Math.floor(diff / 86_400_000)}d`;
  const d = new Date(ms);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** Texto do selo de não-lidas do atendimento (FAB + drawer): vermelho, some
 *  em 0, teto "99+" — igual ao app (o sino do cabeçalho usa "9+", outro
 *  componente). '' = sem selo. */
export const formatUnreadBadge = (n) => {
  const v = Math.max(0, Math.trunc(Number(n) || 0));
  return v <= 0 ? '' : v > 99 ? '99+' : String(v);
};

/** Documento do Firestore → notificação (mesmos campos e fallbacks do
 *  AppNotificationModel.fromDoc: 'Alguém', read false, createdAt agora).
 *  Aceita DocumentSnapshot ({ id, data() }), { id, data: {...} } ou um
 *  objeto simples com os campos. */
export function notificationFromDoc(doc) {
  const d = typeof doc?.data === 'function' ? (doc.data() || {}) : (doc?.data ?? doc ?? {});
  return {
    id: doc?.id ?? d.id ?? '',
    recipientUserId: d.recipientUserId ?? '',
    type: d.type ?? '',
    actorUserId: d.actorUserId ?? '',
    actorUserName: d.actorUserName || 'Alguém',
    actorPhotoUrl: d.actorPhotoUrl ?? null,
    postId: d.postId ?? '',
    postTitle: d.postTitle ?? '',
    commentId: d.commentId ?? '',
    replyId: d.replyId ?? null,
    previewText: d.previewText ?? null,
    createdAt: new Date(toMs(d.createdAt, Date.now())),
    read: d.read === true,
  };
}

/** Deep-link da notificação — mesmo destino do app (PostDetailArgs com
 *  highlightCommentId/highlightReplyId): a matéria com ?c= e, quando a ação
 *  foi numa resposta, &r=. O deep-link de comments.js expande e destaca. */
export function notificationHref(n) {
  const base = `/materia/${encodeURIComponent(n.postId)}?c=${encodeURIComponent(n.commentId)}`;
  return n.replyId ? `${base}&r=${encodeURIComponent(n.replyId)}` : base;
}

const initials = (name) => (String(name || '').trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join('') || '?').toUpperCase();

/** Avatar do autor + selo de tipo (igual ao Stack AppAvatar + selo do app):
 *  coração vermelho para curtida, ↩ laranja para resposta. */
function avatarHtmlFor(n) {
  const photo = typeof n.actorPhotoUrl === 'string' && /^https:\/\//i.test(n.actorPhotoUrl)
    ? n.actorPhotoUrl : null;
  const inner = photo
    ? `<img src="${esc(photo)}" alt="" width="42" height="42" loading="lazy" decoding="async">`
    : `<span class="ntile__ini">${esc(initials(n.actorUserName))}</span>`;
  const like = n.type === 'comment_like';
  return `<span class="ntile__avatar">${inner}`
    + `<span class="ntile__badge ${like ? 'ntile__badge--like' : 'ntile__badge--reply'}" aria-hidden="true">${like ? '♥' : '↩'}</span></span>`;
}

/** Um item da lista — igual ao _NotificationTile do app: nome em negrito +
 *  ação, prévia entre aspas, tempo; não-lida com fundo laranja 6% + ponto. */
export function notificationTileHtml(n) {
  const action = n.type === 'comment_like' ? 'curtiu seu comentário' : 'respondeu ao seu comentário';
  const preview = (n.previewText || '').trim();
  return `<a class="ntile${n.read ? '' : ' ntile--unread'}" href="${esc(notificationHref(n))}" data-link data-notification-id="${esc(n.id)}">`
    + avatarHtmlFor(n)
    + `<span class="ntile__body"><span class="ntile__text"><strong>${esc(n.actorUserName)}</strong> ${action}</span>`
    + (preview ? `<span class="ntile__preview">"${esc(preview)}"</span>` : '')
    + `<span class="ntile__time">${esc(timeAgo(n.createdAt))}</span></span>`
    + (n.read ? '' : '<span class="ntile__dot" aria-hidden="true"></span>')
    + `</a>`;
}

/** Linha fixa do atendimento no topo — igual ao _SupportNotificationTile do
 *  app, com os mesmos textos (usuário e atendente). */
export function supportRowHtml(unread, asAgent = false) {
  const n = Math.max(0, Math.floor(Number(unread) || 0));
  const text = asAgent
    ? (n === 1 ? '1 conversa com mensagens não lidas' : `${n} conversas com mensagens não lidas`)
    : (n === 1 ? 'Você tem 1 mensagem do atendimento' : `Você tem ${n} mensagens do atendimento`);
  return `<a class="ntile ntile--unread ntile--support" href="/atendimento" data-link data-support-row>`
    + `<span class="ntile__avatar ntile__avatar--support"><span aria-hidden="true">💬</span></span>`
    + `<span class="ntile__body"><span class="ntile__text"><strong>Atendimento Horizonte News</strong></span>`
    + `<span class="ntile__preview">${esc(text)}</span></span>`
    + `<span class="ntile__dot" aria-hidden="true"></span></a>`;
}

// ── Acesso ao Firestore ─────────────────────────────────────────────────────
// Via sdkHandles() (como comments.js): firebase.js continua sem
// updateDoc/deleteDoc/addDoc/runTransaction (guarda em security.test.mjs).
let sdkCache = null;
async function sdk() {
  if (!sdkCache) sdkCache = await F.sdkHandles();
  return sdkCache;
}
const notificationsCol = (fsM, db) => fsM.collection(db, NOTIFICATIONS_COLLECTION);
const unreadQuery = (fsM, db, uid) => fsM.query(notificationsCol(fsM, db),
  fsM.where('recipientUserId', '==', uid), fsM.where('read', '==', false));

/** Stream com as notificações do usuário, mais recentes primeiro (igual ao
 *  AppNotificationService.watchMyNotifications). Devolve a função de
 *  cancelamento. Sem uid, chama cb([]) e não assina nada. */
export function watchMyNotifications(uid, cb) {
  if (!uid) { cb([]); return () => {}; }
  let unsub = null; let stopped = false;
  sdk().then(({ db, fsM }) => {
    if (stopped) return;
    unsub = fsM.onSnapshot(
      fsM.query(notificationsCol(fsM, db),
        fsM.where('recipientUserId', '==', uid),
        fsM.orderBy('createdAt', 'desc'),
        fsM.limit(NOTIFICATIONS_LIMIT)),
      (snap) => cb(snap.docs.map(notificationFromDoc)),
      () => {},
    );
  }).catch(() => {});
  return () => { stopped = true; if (unsub) unsub(); };
}

/** Stream só com a contagem de não lidas — usado pelo badge do sino, sem
 *  montar a lista inteira (igual ao AppNotificationService.watchUnreadCount). */
export function watchUnreadCount(uid, cb) {
  if (!uid) { cb(0); return () => {}; }
  let unsub = null; let stopped = false;
  sdk().then(({ db, fsM }) => {
    if (stopped) return;
    unsub = fsM.onSnapshot(unreadQuery(fsM, db, uid), (snap) => cb(snap.docs.length), () => {});
  }).catch(() => {});
  return () => { stopped = true; if (unsub) unsub(); };
}

/** Contagem de mensagens não lidas do atendimento, em tempo real
 *  (support_conversations/{uid}.unreadUser — igual ao SupportProvider do
 *  app). O sino soma com as não-lidas de notificações. */
export function watchSupportUnread(uid, cb) {
  if (!uid) { cb(0); return () => {}; }
  let unsub = null; let stopped = false;
  sdk().then(({ db, fsM }) => {
    if (stopped) return;
    unsub = fsM.onSnapshot(fsM.doc(db, SUPPORT_CONVERSATIONS_COLLECTION, uid),
      (snap) => cb(snap.exists() ? (Number(snap.data()?.unreadUser) || 0) : 0), () => {});
  }).catch(() => {});
  return () => { stopped = true; if (unsub) unsub(); };
}

/** Marca uma notificação como lida — só o campo `read`, como as regras
 *  exigem (validNotificationMarkRead). Devolve true se gravou. */
export async function markAsRead(id) {
  if (!id) return false;
  try {
    const { db, fsM } = await sdk();
    await fsM.updateDoc(fsM.doc(db, NOTIFICATIONS_COLLECTION, id), { read: true });
    return true;
  } catch { return false; }
}

/** Marca todas as não-lidas como lidas num único batch (igual ao
 *  AppNotificationService.markAllAsRead). Devolve quantas foram marcadas. */
export async function markAllAsRead(uid) {
  if (!uid) return 0;
  try {
    const { db, fsM } = await sdk();
    const snap = await fsM.getDocs(unreadQuery(fsM, db, uid));
    if (snap.empty) return 0;
    const batch = fsM.writeBatch(db);
    snap.docs.forEach((d) => batch.update(d.ref, { read: true }));
    await batch.commit();
    return snap.docs.length;
  } catch { return 0; }
}

/** Mensagens não lidas do atendimento (leitura única; 0 se não há conversa).
 *  A regra permite: só o dono (ou atendente) lê support_conversations/{uid}. */
export async function getSupportUnread(uid) {
  if (!uid) return 0;
  try {
    const { db, fsM } = await sdk();
    const snap = await fsM.getDoc(fsM.doc(db, SUPPORT_CONVERSATIONS_COLLECTION, uid));
    if (!snap.exists()) return 0;
    return Number(snap.data()?.unreadUser) || 0;
  } catch { return 0; }
}

// ── Estilos ─────────────────────────────────────────────────────────────────

export const NOTIFICATIONS_CSS = `
.npage{max-width:720px;margin:0 auto;padding:8px 0 32px}
.npage__head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 16px}
.npage__title{font-size:18px;font-weight:800;color:var(--tx);margin:0}
.npage__markall{background:none;border:0;color:var(--or);font-size:12px;font-weight:700;cursor:pointer;padding:6px 0}
.npage__markall:hover{text-decoration:underline}
.npage__markall:disabled{opacity:.5;cursor:default;text-decoration:none}
.npage__list{display:flex;flex-direction:column}
.npage__list .ntile{border-top:1px solid var(--line)}
.npage__list .ntile:last-child{border-bottom:1px solid var(--line)}
.ntile{display:flex;align-items:flex-start;gap:12px;padding:12px 16px;color:inherit;text-decoration:none}
.ntile--unread{background:rgba(255,107,0,.06)}
.ntile__avatar{position:relative;flex:none;width:42px;height:42px}
.ntile__avatar img{width:42px;height:42px;border-radius:50%;object-fit:cover;display:block}
.ntile__ini{display:flex;align-items:center;justify-content:center;width:42px;height:42px;border-radius:50%;background:var(--surface);color:var(--tx);font-weight:800;font-size:15px}
.ntile__avatar--support{background:var(--or);border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:20px}
.ntile__badge{position:absolute;right:-2px;bottom:-2px;display:flex;align-items:center;justify-content:center;width:18px;height:18px;border-radius:50%;border:2px solid var(--bg);color:#fff;font-size:10px;line-height:1}
.ntile__badge--reply{background:var(--or)}
.ntile__badge--like{background:#e53935}
.ntile__body{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px}
.ntile__text{font-size:13px;line-height:1.35;color:var(--tx2)}
.ntile__text strong{color:var(--tx);font-weight:700}
.ntile__preview{font-size:12px;font-style:italic;color:var(--mute);overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.ntile__time{font-size:11px;color:var(--mute)}
.ntile__dot{flex:none;width:8px;height:8px;margin-top:6px;border-radius:50%;background:var(--or)}
.npage__empty{padding:32px;text-align:center;color:var(--mute)}
.npage__empty-icon{font-size:56px;line-height:1;opacity:.6}
.npage__empty h2{font-size:15px;color:var(--tx);font-weight:600;margin:14px 0 6px}
.npage__empty p{font-size:12px;margin:0}
.npage__login{padding:32px 16px;text-align:center;color:var(--mute);font-size:13px}
.npage__login .btn{margin-top:12px}
.nbell-badge{position:absolute;top:-3px;right:-3px;min-width:16px;min-height:16px;padding:1px 5px;border-radius:999px;background:var(--or);color:#fff;font-size:9px;font-weight:800;line-height:1.2;text-align:center;border:1.5px solid var(--bg)}
.has-unread{position:relative}
`;

function ensureCss() {
  if (document.getElementById('notifications-css')) return;
  const style = document.createElement('style');
  style.id = 'notifications-css';
  style.textContent = NOTIFICATIONS_CSS;
  document.head.appendChild(style);
}

// ── Tela ────────────────────────────────────────────────────────────────────

/** Monta a central de notificações num elemento. Exige login: deslogado vê o
 *  convite para entrar (link /entrar). Ao abrir, marca tudo como lido (como
 *  o app); tocar numa notificação marca como lida e navega para a matéria
 *  (o roteador intercepta o data-link). Devolve a função de cleanup
 *  (desinscreve os listeners). */
export function mountNotificationsPage(host) {
  if (typeof host === 'string') host = document.querySelector(host);
  if (!host) return () => {};
  ensureCss();
  const state = {
    destroyed: false, unsubs: [], uid: null,
    items: [], supportUnread: 0, markedAll: false, authed: null,
  };

  const loginHtml = `<section class="npage" aria-label="Notificações">
    <div class="npage__login"><p>Entre para ver suas notificações.</p>
    <a class="btn" href="/entrar" data-link>Entrar</a></div></section>`;

  const shellHtml = `<section class="npage" aria-label="Notificações">
    <div class="npage__head"><h1 class="npage__title">Notificações</h1>
    <button type="button" class="npage__markall" data-action="mark-all">Marcar tudo como lido</button></div>
    <div class="npage__support"></div>
    <div class="npage__list" role="list"></div>
    <div class="npage__empty" hidden>
      <div class="npage__empty-icon" aria-hidden="true">🔔</div>
      <h2>Nenhuma notificação ainda</h2>
      <p>Quando alguém responder ou curtir seus comentários, você vê aqui.</p>
    </div></section>`;

  function render() {
    if (state.destroyed) return;
    const listEl = host.querySelector('.npage__list');
    const supportEl = host.querySelector('.npage__support');
    const emptyEl = host.querySelector('.npage__empty');
    if (!listEl) return;
    listEl.innerHTML = state.items.map(notificationTileHtml).join('');
    if (supportEl) supportEl.innerHTML = state.supportUnread > 0 ? supportRowHtml(state.supportUnread) : '';
    if (emptyEl) emptyEl.hidden = state.items.length > 0 || state.supportUnread > 0;
  }

  function stopListeners() {
    state.unsubs.forEach((u) => { try { u(); } catch { /* ignora */ } });
    state.unsubs = [];
  }

  function startFor(uid) {
    stopListeners();
    state.uid = uid;
    state.markedAll = false;
    state.items = [];
    state.supportUnread = 0;
    host.innerHTML = shellHtml;
    state.unsubs.push(watchMyNotifications(uid, (items) => {
      if (state.destroyed) return;
      state.items = items;
      render();
      // Ao abrir a central, tudo visível é considerado "visto" (igual ao app).
      if (!state.markedAll) {
        state.markedAll = true;
        markAllAsRead(uid);
      }
    }));
    state.unsubs.push(watchSupportUnread(uid, (n) => {
      if (state.destroyed) return;
      state.supportUnread = n;
      render();
    }));
  }

  function showLogin() {
    stopListeners();
    state.uid = null;
    state.authed = false;
    host.innerHTML = loginHtml;
  }

  async function onClick(e) {
    const markAllBtn = e.target.closest('[data-action="mark-all"]');
    if (markAllBtn) {
      if (!state.uid || markAllBtn.disabled) return;
      markAllBtn.disabled = true;
      try { await markAllAsRead(state.uid); } finally { if (!state.destroyed) markAllBtn.disabled = false; }
      return;
    }
    // Não previne o padrão: o roteador intercepta o data-link e navega.
    const tile = e.target.closest('[data-notification-id]');
    if (tile) markAsRead(tile.dataset.notificationId);
  }
  host.addEventListener('click', onClick);

  (async () => {
    try {
      const user = await F.currentUser();
      if (state.destroyed) return;
      state.authed = !!user;
      if (user) startFor(user.uid);
      else showLogin();
      const authUnsub = await F.onUserChange((u) => {
        if (state.destroyed) return;
        if (u && u.uid !== state.uid) startFor(u.uid);
        else if (!u && state.authed !== false) showLogin();
      });
      state.unsubs.push(() => { try { authUnsub?.(); } catch { /* ignora */ } });
    } catch {
      if (!state.destroyed) showLogin();
    }
  })();

  return () => {
    state.destroyed = true;
    stopListeners();
    host.removeEventListener('click', onClick);
  };
}

// ── Sino do cabeçalho ────────────────────────────────────────────────────────

/** Liga o badge de não-lidas ao sino do cabeçalho (igual ao NotificationBell
 *  do app: soma notificações não lidas + mensagens do atendimento; esconde
 *  quando 0, mostra "9+" acima de 9). O integrador chama com o elemento do
 *  sino; não edita index.html nem app.js. Devolve a função de cleanup. */
export function initNotificationBell(buttonEl) {
  if (!buttonEl) return () => {};
  let badge = buttonEl.querySelector('[data-nbell-badge]');
  if (!badge) {
    badge = document.createElement('span');
    badge.className = 'nbell-badge';
    badge.setAttribute('data-nbell-badge', '');
    badge.hidden = true;
    buttonEl.appendChild(badge);
  }
  const state = { destroyed: false, unsubs: [], notif: 0, support: 0 };

  const paint = () => {
    const total = state.notif + state.support;
    badge.hidden = total <= 0;
    badge.textContent = total > 9 ? '9+' : String(total);
    buttonEl.classList.toggle('has-unread', total > 0);
  };

  function startFor(uid) {
    state.unsubs.forEach((u) => { try { u(); } catch { /* ignora */ } });
    state.unsubs = [];
    state.unsubs.push(watchUnreadCount(uid, (n) => { state.notif = n; paint(); }));
    state.unsubs.push(watchSupportUnread(uid, (n) => { state.support = n; paint(); }));
  }

  (async () => {
    try {
      const user = await F.currentUser();
      if (state.destroyed) return;
      if (user) startFor(user.uid);
      const authUnsub = await F.onUserChange((u) => {
        if (state.destroyed) return;
        if (u) startFor(u.uid);
        else {
          state.unsubs.forEach((fn) => { try { fn(); } catch { /* ignora */ } });
          state.unsubs = [];
          state.notif = 0; state.support = 0; paint();
        }
      });
      state.unsubs.push(() => { try { authUnsub?.(); } catch { /* ignora */ } });
    } catch { /* sem SDK: sino sem badge */ }
  })();

  return () => {
    state.destroyed = true;
    state.unsubs.forEach((u) => { try { u(); } catch { /* ignora */ } });
    badge.remove();
  };
}
