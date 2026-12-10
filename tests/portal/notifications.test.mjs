// Testes do módulo de notificações (Etapa 5 — paridade site↔app).
// Rodar:  TZ=America/Fortaleza node --test tests/portal/notifications.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  NOTIFICATIONS_LIMIT,
  timeAgo, notificationFromDoc, notificationHref,
  notificationTileHtml, supportRowHtml, NOTIFICATIONS_CSS, formatUnreadBadge,
} from '../../public/portal/js/notifications.js';

const src = fs.readFileSync(new URL('../../public/portal/js/notifications.js', import.meta.url), 'utf8');

const NOW = new Date(2026, 11, 9, 12, 0, 0); // 09/12/2026 12:00 local
const ago = (ms) => new Date(NOW.getTime() - ms);

const fullDoc = {
  id: 'reply_p1_c1',
  data: {
    recipientUserId: 'u-dono',
    type: 'comment_reply',
    actorUserId: 'u-ator',
    actorUserName: 'Maria',
    actorPhotoUrl: 'https://exemplo.com/foto.jpg',
    postId: 'p1',
    postTitle: 'Notícia teste',
    commentId: 'c1',
    replyId: 'r1',
    previewText: 'Concordo totalmente!',
    createdAt: ago(5 * 60_000),
    read: false,
  },
};

// ── timeAgo ─────────────────────────────────────────────────────────────────
test('timeAgo: todos os intervalos, igual ao _timeAgo do app', () => {
  assert.equal(timeAgo(ago(0), NOW), 'agora');
  assert.equal(timeAgo(ago(30_000), NOW), 'agora');
  assert.equal(timeAgo(ago(59_000), NOW), 'agora');
  assert.equal(timeAgo(ago(60_000), NOW), '1min');
  assert.equal(timeAgo(ago(59 * 60_000), NOW), '59min');
  assert.equal(timeAgo(ago(3_600_000), NOW), '1h');
  assert.equal(timeAgo(ago(23 * 3_600_000), NOW), '23h');
  assert.equal(timeAgo(ago(86_400_000), NOW), '1d');
  assert.equal(timeAgo(ago(6 * 86_400_000), NOW), '6d');
  assert.equal(timeAgo(ago(7 * 86_400_000), NOW), '02/12'); // 7 dias → DD/MM
  assert.equal(timeAgo(ago(30 * 86_400_000), NOW), '09/11');
  assert.equal(timeAgo(new Date(2026, 0, 5, 10, 0, 0), NOW), '05/01'); // zero à esquerda
});

test('timeAgo: futuro vale "agora"; aceita Timestamp, número e null', () => {
  assert.equal(timeAgo(new Date(NOW.getTime() + 60_000), NOW), 'agora');
  assert.equal(timeAgo({ toDate: () => ago(2 * 60_000) }, NOW), '2min');
  assert.equal(timeAgo(ago(3 * 60_000).getTime(), NOW), '3min');
  assert.equal(timeAgo(null, NOW), 'agora');
  assert.equal(timeAgo(undefined, NOW), 'agora');
});

// ── notificationFromDoc ─────────────────────────────────────────────────────
test('notificationFromDoc: mapeia todos os campos do AppNotificationModel', () => {
  const n = notificationFromDoc(fullDoc);
  assert.equal(n.id, 'reply_p1_c1');
  assert.equal(n.recipientUserId, 'u-dono');
  assert.equal(n.type, 'comment_reply');
  assert.equal(n.actorUserId, 'u-ator');
  assert.equal(n.actorUserName, 'Maria');
  assert.equal(n.actorPhotoUrl, 'https://exemplo.com/foto.jpg');
  assert.equal(n.postId, 'p1');
  assert.equal(n.postTitle, 'Notícia teste');
  assert.equal(n.commentId, 'c1');
  assert.equal(n.replyId, 'r1');
  assert.equal(n.previewText, 'Concordo totalmente!');
  assert.ok(n.createdAt instanceof Date);
  assert.equal(n.read, false);
});

test('notificationFromDoc: doc parcial usa os fallbacks do app', () => {
  const n = notificationFromDoc({ id: 'n1', data: { postId: 'p9' } });
  assert.equal(n.id, 'n1');
  assert.equal(n.actorUserName, 'Alguém');
  assert.equal(n.actorUserId, '');
  assert.equal(n.actorPhotoUrl, null);
  assert.equal(n.replyId, null);
  assert.equal(n.previewText, null);
  assert.equal(n.read, false);
  assert.ok(n.createdAt instanceof Date);
  // Nome vazio também vira 'Alguém'.
  assert.equal(notificationFromDoc({ id: 'n2', data: { actorUserName: '' } }).actorUserName, 'Alguém');
});

test('notificationFromDoc: aceita snapshot com data() e Timestamp do Firestore', () => {
  const createdAt = { toDate: () => new Date(2026, 11, 8, 10, 30, 0) };
  const n = notificationFromDoc({ id: 'n3', data: () => ({ type: 'comment_like', read: true, createdAt }) });
  assert.equal(n.type, 'comment_like');
  assert.equal(n.read, true);
  assert.equal(n.createdAt.getTime(), new Date(2026, 11, 8, 10, 30, 0).getTime());
});

// ── notificationHref ────────────────────────────────────────────────────────
test('notificationHref: deep-link ?c= e ?c=&r=, igual ao app', () => {
  assert.equal(notificationHref({ postId: 'p1', commentId: 'c1', replyId: 'r1' }), '/materia/p1?c=c1&r=r1');
  assert.equal(notificationHref({ postId: 'p1', commentId: 'c1', replyId: null }), '/materia/p1?c=c1');
  assert.equal(notificationHref({ postId: 'p1', commentId: 'c1' }), '/materia/p1?c=c1');
});

// ── notificationTileHtml ────────────────────────────────────────────────────
test('notificationTileHtml: texto do app, prévia entre aspas e tempo', () => {
  const html = notificationTileHtml(notificationFromDoc(fullDoc));
  assert.match(html, /data-notification-id="reply_p1_c1"/);
  assert.match(html, /href="\/materia\/p1\?c=c1&amp;r=r1"/);
  assert.match(html, /data-link/);
  assert.match(html, /<strong>Maria<\/strong> respondeu ao seu comentário/);
  assert.match(html, /"Concordo totalmente!"/);
  assert.match(html, /ntile__time/);
  const like = notificationTileHtml(notificationFromDoc({
    id: 'like_p1_c1_u2', data: { ...fullDoc.data, type: 'comment_like', replyId: null, previewText: null },
  }));
  assert.match(like, /curtiu seu comentário/);
  assert.equal(like.includes('ntile__preview'), false); // curtida não tem prévia
});

test('notificationTileHtml: não-lida tem fundo laranja + ponto; lida não tem', () => {
  const unread = notificationTileHtml(notificationFromDoc(fullDoc));
  assert.match(unread, /ntile--unread/);
  assert.match(unread, /ntile__dot/);
  const read = notificationTileHtml(notificationFromDoc({
    id: 'n4', data: { ...fullDoc.data, read: true },
  }));
  assert.equal(read.includes('ntile--unread'), false);
  assert.equal(read.includes('ntile__dot'), false);
});

test('notificationTileHtml: escapa HTML no nome e na prévia; selo por tipo', () => {
  const html = notificationTileHtml(notificationFromDoc({
    id: 'n5',
    data: {
      ...fullDoc.data,
      actorUserName: '<script>alert(1)</script>',
      previewText: '<b>oi</b> & "tchau"',
    },
  }));
  assert.equal(html.includes('<script>'), false);
  assert.equal(html.includes('<b>oi</b>'), false);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /&lt;b&gt;oi&lt;\/b&gt; &amp; &quot;tchau&quot;/);
  assert.match(html, /ntile__badge--reply/);
  assert.match(notificationTileHtml(notificationFromDoc({
    id: 'n6', data: { ...fullDoc.data, type: 'comment_like' },
  })), /ntile__badge--like/);
});

// ── supportRowHtml ──────────────────────────────────────────────────────────
test('supportRowHtml: textos do app, singular/plural, usuário e atendente', () => {
  assert.match(supportRowHtml(1), /Você tem 1 mensagem do atendimento/);
  assert.match(supportRowHtml(3), /Você tem 3 mensagens do atendimento/);
  assert.match(supportRowHtml(1, true), /1 conversa com mensagens não lidas/);
  assert.match(supportRowHtml(5, true), /5 conversas com mensagens não lidas/);
  for (const html of [supportRowHtml(1), supportRowHtml(2, true)]) {
    assert.match(html, /Atendimento Horizonte News/);
    assert.match(html, /href="\/atendimento"/);
    assert.match(html, /ntile--support/);
    assert.match(html, /ntile--unread/);
  }
});

// ── CSS ─────────────────────────────────────────────────────────────────────
test('NOTIFICATIONS_CSS: contém os seletores principais e as variáveis do portal', () => {
  assert.equal(NOTIFICATIONS_LIMIT, 100);
  for (const sel of ['.npage', '.npage__head', '.npage__title', '.npage__markall',
    '.npage__list', '.npage__empty', '.ntile', '.ntile--unread', '.ntile__avatar',
    '.ntile__badge', '.ntile__badge--like', '.ntile__badge--reply', '.ntile__body',
    '.ntile__text', '.ntile__preview', '.ntile__time', '.ntile__dot',
    '.npage__login', '.nbell-badge']) {
    assert.ok(NOTIFICATIONS_CSS.includes(sel), `falta ${sel}`);
  }
  assert.match(NOTIFICATIONS_CSS, /rgba\(255,107,0,\.06\)/); // laranja 6% da não-lida
  for (const v of ['var(--or)', 'var(--tx)', 'var(--tx2)', 'var(--mute)', 'var(--line)', 'var(--bg)', 'var(--surface)']) {
    assert.ok(NOTIFICATIONS_CSS.includes(v), `falta ${v}`);
  }
});

// ── Fiação / segurança ──────────────────────────────────────────────────────
test('notifications.js: lê via sdkHandles, nunca cria notificações', () => {
  assert.match(src, /F\.sdkHandles\(\)/);
  assert.match(src, /fsM\.collection\(db, NOTIFICATIONS_COLLECTION\)/);
  assert.match(src, /orderBy\('createdAt', 'desc'\)/);
  assert.match(src, /fsM\.limit\(NOTIFICATIONS_LIMIT\)/);
  assert.match(src, /where\('recipientUserId', '==', uid\)/);
  assert.match(src, /where\('read', '==', false\)/);
  assert.match(src, /fsM\.writeBatch\(db\)/); // markAllAsRead em batch
  assert.equal(src.includes("setDoc(fsM.doc(db, 'notifications'"), false);
  assert.equal(src.includes("setDoc(fsM.doc(db, NOTIFICATIONS_COLLECTION"), false);
  assert.match(src, /updateDoc\(fsM\.doc\(db, NOTIFICATIONS_COLLECTION, id\), \{ read: true \}\)/);
});

test('notifications.js: monta a tela, o sino e o estado vazio do app', () => {
  assert.match(src, /export function mountNotificationsPage\(host\)/);
  assert.match(src, /export function initNotificationBell\(buttonEl\)/);
  assert.match(src, /Nenhuma notificação ainda/);
  assert.match(src, /Quando alguém responder ou curtir seus comentários, você vê aqui\./);
  assert.match(src, /href="\/entrar"/); // convite de login
  assert.match(src, /style\.id = 'notifications-css'/);
  assert.match(src, /markAllAsRead\(uid\)/); // marca tudo ao abrir
  assert.match(src, /data-notification-id/);
  assert.match(src, /getSupportUnread/);
  assert.match(src, /support_conversations/);
  assert.match(src, /unreadUser/);
  assert.match(src, /9\+/); // badge "9+" igual ao app
});

test('formatUnreadBadge: selo do atendimento/FAB — some em 0, teto 99+', () => {
  assert.equal(formatUnreadBadge(0), '');
  assert.equal(formatUnreadBadge(5), '5');
  assert.equal(formatUnreadBadge(99), '99');
  assert.equal(formatUnreadBadge(100), '99+');
  assert.equal(formatUnreadBadge(1000), '99+');
  assert.equal(formatUnreadBadge(-1), '');
  assert.equal(formatUnreadBadge(null), '');
});
