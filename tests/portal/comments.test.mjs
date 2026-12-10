// Testes do sistema de comentários do portal (Etapa 4 — paridade site↔app).
// Espelha lib/widgets/comments_section.dart + firestore.rules (comentários).
// Rodar:  TZ=America/Fortaleza node --test tests/portal/comments.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  COMMENT_COOLDOWN_MS, COMMENT_LIST_LIMIT, COMMENT_TEXT_LIMIT,
  COMMENT_MAX_LENGTH, REPORT_REASONS,
  tsToMs, timeAgo, totalCount, visibleDocs, commentTextOk, cooldownWaitMs,
  previewText, sortCommentsDesc, sortRepliesAsc,
  buildRootPayload, buildReplyPayload, displayNameOf,
  notificationId, reportId, buildReportFields,
} from '../../public/portal/js/comments.js';

const src = fs.readFileSync(new URL('../../public/portal/js/comments.js', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../../public/portal/css/portal.css', import.meta.url), 'utf8');
const appJs = fs.readFileSync(new URL('../../public/portal/js/app.js', import.meta.url), 'utf8');
const xpJs = fs.readFileSync(new URL('../../public/portal/js/xp.js', import.meta.url), 'utf8');
const apiJs = fs.readFileSync(new URL('../../public/portal/js/api.js', import.meta.url), 'utf8');

const NOW = Date.UTC(2026, 11, 9, 12, 0, 0); // 09/12/2026 12:00 UTC
const tsLike = (ms) => ({ toDate: () => new Date(ms) });

// ── Tempo relativo (igual ao _timeAgo do app) ───────────────────────────────
test('timeAgo: agora, minutos, horas, dias e data — igual ao app', () => {
  assert.equal(timeAgo(NOW - 30_000, NOW), 'agora');
  assert.equal(timeAgo(NOW - 5 * 60_000, NOW), '5min');
  assert.equal(timeAgo(NOW - 3 * 3_600_000, NOW), '3h');
  assert.equal(timeAgo(NOW - 2 * 86_400_000, NOW), '2d');
  const tenDays = NOW - 10 * 86_400_000;
  const d = new Date(tenDays);
  assert.equal(timeAgo(tenDays, NOW), `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`);
  assert.equal(timeAgo(tsLike(NOW - 90_000), NOW), '1min'); // Timestamp do Firestore
  assert.equal(timeAgo(null, NOW), 'agora'); // serverTimestamp pendente
  assert.equal(tsToMs(null, NOW), NOW);
});

// ── Contador e visibilidade ─────────────────────────────────────────────────
test('totalCount: raízes + TODAS as respostas (igual ao app)', () => {
  assert.equal(totalCount([]), 0);
  assert.equal(totalCount([{ repliesCount: 3 }, { repliesCount: 0 }, {}]), 6);
  assert.equal(totalCount([{ repliesCount: 2 }]), 3);
});

test('visibleDocs: ocultos só aparecem para admin (filtro no cliente, igual ao app)', () => {
  const docs = [
    { data: { hidden: true } },
    { data: {} },
    { data: { hidden: false } },
  ];
  assert.equal(visibleDocs(docs, false).length, 2);
  assert.equal(visibleDocs(docs, true).length, 3);
  assert.deepEqual(visibleDocs([], false), []);
});

// ── Validação de texto e cooldown ───────────────────────────────────────────
test('commentTextOk: 1..10000 caracteres (igual às regras)', () => {
  assert.equal(commentTextOk(''), false);
  assert.equal(commentTextOk('   '), false);
  assert.equal(commentTextOk('oi'), true);
  assert.equal(commentTextOk('x'.repeat(10000)), true);
  assert.equal(commentTextOk('x'.repeat(10001)), false);
  assert.equal(COMMENT_MAX_LENGTH, 10000);
});

test('cooldownWaitMs: 10 s entre envios (igual às regras)', () => {
  assert.equal(COMMENT_COOLDOWN_MS, 10000);
  assert.equal(cooldownWaitMs(null, NOW), 0);
  assert.equal(cooldownWaitMs(NOW - 11_000, NOW), 0);
  assert.equal(cooldownWaitMs(NOW - 4_000, NOW), 6000);
  assert.equal(cooldownWaitMs(NOW, NOW), 10000);
});

test('previewText: até 120 caracteres (igual ao app)', () => {
  assert.equal(previewText('  oi  '), 'oi');
  assert.equal(previewText('x'.repeat(120)).length, 120);
  assert.equal(previewText('x'.repeat(121)), `${'x'.repeat(120)}…`);
});

// ── Ordenação ───────────────────────────────────────────────────────────────
test('sortCommentsDesc/sortRepliesAsc: mesma ordem do app', () => {
  const docs = [
    { id: 'a', data: { createdAt: tsLike(NOW - 1000) } },
    { id: 'b', data: { createdAt: tsLike(NOW - 3000) } },
    { id: 'c', data: { createdAt: tsLike(NOW - 2000) } },
  ];
  assert.deepEqual(sortCommentsDesc(docs).map((d) => d.id), ['a', 'c', 'b']);
  assert.deepEqual(sortRepliesAsc(docs).map((d) => d.id), ['b', 'c', 'a']);
  assert.equal(COMMENT_LIST_LIMIT, 50); // limit 50 da lista, igual ao app
  assert.equal(COMMENT_TEXT_LIMIT, 1500); // "ver mais" acima de 1500, igual ao app
});

// ── Payloads (conjunto EXATO de campos das regras) ──────────────────────────
const user = { uid: 'u1', displayName: 'Maria', email: 'maria@x.com' };
const xp = { level: 3, achievements: ['first_login'], avatarId: 'animais_02', username: 'maria', photoUrl: 'https://img/x.jpg', equippedPetId: 'pet_03' };

test('buildRootPayload: campos exatos, padrões e opcionais omitidos quando ausentes', () => {
  const p = buildRootPayload({ user, xp, text: '  oi!  ' });
  assert.deepEqual(Object.keys(p).sort(), ['createdAt', 'likesCount', 'repliesCount', 'text', 'userAchievements', 'userAvatarId', 'userEquippedPetId', 'userId', 'userLevel', 'userName', 'userPhotoUrl', 'username'].sort());
  assert.equal(p.text, 'oi!');
  assert.equal(p.likesCount, 0);
  assert.equal(p.repliesCount, 0);
  assert.equal(p.userLevel, 3);
  assert.deepEqual(p.userAchievements, ['first_login']);
  assert.equal(p.createdAt, 'serverTimestamp'); // vira serverTimestamp() real no envio
  assert.ok(!Object.values(p).includes(undefined), 'nada de undefined (o SDK JS recusa)');

  const minimal = buildRootPayload({ user: { uid: 'u2' }, xp: null, text: 'x' });
  assert.equal(minimal.userName, 'Leitor');
  assert.equal(minimal.userLevel, 1);
  assert.equal(minimal.userAvatarId, 'animais_01');
  assert.equal('username' in minimal, false);
  assert.equal('userPhotoUrl' in minimal, false);
  assert.equal('userEquippedPetId' in minimal, false);
});

test('buildReplyPayload: sem repliesCount, com replyToUsername (igual ao app)', () => {
  const p = buildReplyPayload({ user, xp, text: 'concordo', replyToUsername: 'joao' });
  assert.equal('repliesCount' in p, false);
  assert.equal(p.replyToUsername, 'joao');
  assert.equal(p.likesCount, 0);
});

test('displayNameOf: mesmos fallbacks do app', () => {
  assert.equal(displayNameOf(user, xp), 'Maria');
  assert.equal(displayNameOf({ uid: 'u', email: 'fulano@x.com' }, {}), 'fulano');
  assert.equal(displayNameOf({ uid: 'u' }, {}), 'Leitor');
});

// ── Ids determinísticos (notificações e denúncias) ──────────────────────────
test('notificationId: mesmos ids do AppNotificationService', () => {
  assert.equal(notificationId({ kind: 'reply', postId: 'p1', commentId: 'c1', replyId: 'r1', actorUid: 'u1' }), 'reply_p1_r1');
  assert.equal(notificationId({ kind: 'like', postId: 'p1', commentId: 'c1', actorUid: 'u1' }), 'like_p1_c1_u1');
  assert.equal(notificationId({ kind: 'like', postId: 'p1', commentId: 'c1', replyId: 'r1', actorUid: 'u1' }), 'like_p1_r1_u1');
});

test('reportId/buildReportFields: 1 denúncia por usuário/item, campos exatos', () => {
  assert.equal(reportId({ postId: 'p1', commentId: 'c1', reporterUid: 'u9' }), 'report_p1_c1_u9');
  assert.equal(reportId({ postId: 'p1', commentId: 'c1', parentCommentId: 'c1', replyId: 'r1', reporterUid: 'u9' }), 'report_p1_c1_r1_u9');
  const f = buildReportFields({ postId: 'p1', commentId: 'c1', reporterUid: 'u9', reason: 'spam' });
  assert.deepEqual(Object.keys(f).sort(), ['commentId', 'createdAt', 'postId', 'reason', 'reporterUid', 'status'].sort());
  assert.equal(f.status, 'open');
  assert.equal(f.createdAt, 'serverTimestamp');
  assert.deepEqual(REPORT_REASONS.map((r) => r.id), ['spam', 'odio', 'assedio', 'improprio', 'outro']);
  const fr = buildReportFields({ postId: 'p1', commentId: 'r1', parentCommentId: 'c1', replyId: 'r1', reporterUid: 'u9', reason: 'outro' });
  assert.equal(fr.parentCommentId, 'c1');
  assert.equal(fr.replyId, 'r1');
});

// ── Formas de escrita (guardas de segurança, como em security.test.mjs) ────
test('comments.js: batch atômico igual ao app (item + contador + lastCommentAt)', () => {
  assert.match(src, /batch\.set\(ref, realPayload\(buildReplyPayload/);
  assert.match(src, /batch\.set\(ref, realPayload\(buildRootPayload/);
  assert.match(src, /repliesCount: fsM\.increment\(1\)/);
  assert.match(src, /lastReplyId: ref\.id/);
  assert.match(src, /batch\.update\(fsM\.doc\(db, 'users_xp', user\.uid\), \{ lastCommentAt: fsM\.serverTimestamp\(\) \}\)/);
  // Exclusão de resposta: delete + decremento no MESMO batch (igual ao app).
  assert.match(src, /batch\.delete\(replyRef\(/);
  assert.match(src, /repliesCount: fsM\.increment\(-1\)/);
  assert.match(src, /lastReplyId: commentId/);
  // Curtida: transação com o doc likes/{uid} + contador ±1 juntos.
  assert.match(src, /runTransaction/);
  assert.match(src, /likesCount: fsM\.increment\(1\)/);
  assert.match(src, /likesCount: fsM\.increment\(-1\)/);
  // Edição: só texto/editado/editadoEm, pelo autor (regra validCommentTextEdit).
  assert.match(src, /text: String\(text\)\.trim\(\),\s+edited: true,\s+editedAt: fsM\.serverTimestamp\(\)/);
  // Moderação: hidden/hiddenAt (igual ao AdminCommentService).
  assert.match(src, /hidden: true, hiddenAt: fsM\.serverTimestamp\(\)/);
  assert.match(src, /hidden: false, hiddenAt: fsM\.deleteField\(\)/);
});

test('comments.js: nunca escreve XP, nível, conquistas ou plano', () => {
  // Mesmo critério de security.test.mjs: o campo só é problema na mesma
  // linha de uma escrita (set/updateDoc ou batch).
  for (const f of ['totalXp', 'level:', 'achievements:', 'premiumTier', 'photoUrl:', 'hiddenFromRanking:']) {
    const lines = src.split('\n').filter((l) => l.includes(f) && /(set|update)Doc|batch\./.test(l));
    assert.deepEqual(lines, [], f);
  }
  // O único setDoc em users_xp é a marca anti-spam (lastCommentAt).
  const xpWrites = [...src.matchAll(/fsM\.doc\(db, 'users_xp'[^)]*\)/g)];
  assert.ok(xpWrites.length >= 1);
  assert.equal(/batch\.update\(fsM\.doc\(db, 'users_xp', user\.uid\), \{ lastCommentAt/.test(src), true);
  // Coleções tocadas: só as do sistema de comentários (+ leitura de suspensão/admin/config).
  const cols = [...new Set([...src.matchAll(/fsM\.(?:collection|doc)\(db, '([a-z_]+)'/g)].map((m) => m[1]))].sort();
  assert.deepEqual(cols, ['admins', 'comment_reports', 'comments', 'notifications', 'suspensions', 'users_xp']);
  // Sem auto-curtida e sem XP client-side.
  assert.match(src, /user\.uid === authorUid/);
  assert.equal(/increment\(.*totalXp|totalXp.*increment/.test(src), false);
});

test('xp.js: XP de comentário e de curtida vão pelo Worker (nunca client-side)', () => {
  assert.match(xpJs, /export async function awardComment\(postId, commentId, replyId/);
  assert.match(xpJs, /postXp\('\/v1\/xp\/comment'/);
  assert.match(xpJs, /export async function awardLike\(postId, commentId, replyId/);
  assert.match(xpJs, /postXp\('\/v1\/xp\/like'/);
  assert.match(xpJs, /export const postWorker = postXp/);
});

test('api.js: config global exposta para o commentsEnabled', () => {
  assert.match(apiJs, /export async function fetchAppConfig/);
  assert.match(apiJs, /app_config\/global/);
});

test('app.js: matéria monta a seção de comentários (ponto #comments + import tardio)', () => {
  assert.match(appJs, /<section class="block" id="comments"><\/section>/);
  assert.match(appJs, /import\('\.\/comments\.js'\)/);
  assert.match(appJs, /mountComments\(\{ postId: p\.id, postTitle: p\.title, mountEl: host \}\)/);
  assert.match(appJs, /cleanup\.push\(m\.mountComments/);
});

test('CSS: classes da seção de comentários existem', () => {
  for (const c of ['.cm-toggle', '.cm-composer', '.cm-tile', '.cm-like', '.cm-menu', '.cm-toast', '.cm-highlight', '.cm-replies-toggle', '.cm-sheet-achs']) {
    assert.ok(css.includes(c), c);
  }
});
