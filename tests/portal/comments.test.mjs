// Testes do sistema de comentários do portal (Etapa 4 — paridade site↔app).
// Espelha lib/widgets/comments_section.dart + firestore.rules (comentários).
// Rodar:  TZ=America/Fortaleza node --test tests/portal/comments.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  COMMENT_COOLDOWN_MS, COMMENT_LIST_LIMIT, COMMENT_TEXT_LIMIT,
  COMMENT_MAX_LENGTH, REPORT_REASONS,
  SEND_TIMEOUT_MS, COMMENT_STALE_MS, COMMENT_RESUBSCRIBE_DELAYS,
  withTimeout, nextResubscribeDelay, isSnapshotStale, pendingSendMatches,
  tsToMs, timeAgo, totalCount, confirmedTotalCount, visibleDocs, commentTextOk, cooldownWaitMs,
  previewText, sortCommentsDesc, sortRepliesAsc,
  buildRootPayload, buildReplyPayload, displayNameOf,
  notificationId, reportId, buildReportFields,
} from '../../public/portal/js/comments.js';

const src = fs.readFileSync(new URL('../../public/portal/js/comments.js', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../../public/portal/css/portal.css', import.meta.url), 'utf8');
const appJs = fs.readFileSync(new URL('../../public/portal/js/app.js', import.meta.url), 'utf8');
const xpJs = fs.readFileSync(new URL('../../public/portal/js/xp.js', import.meta.url), 'utf8');
const apiJs = fs.readFileSync(new URL('../../public/portal/js/api.js', import.meta.url), 'utf8');
const indexHtml = fs.readFileSync(new URL('../../public/index.html', import.meta.url), 'utf8');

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

// ── Envio com timeout + retry (correção do "Enviando…" infinito) ───────────
// O botão travava porque batch.commit() não tem timeout interno: se o ack do
// servidor se perde, a promise nunca resolve e o finally nunca roda.
test('withTimeout: resolve rápido passa; promessa que nunca resolve rejeita com code timeout', async () => {
  assert.equal(await withTimeout(Promise.resolve('ok'), 100, 'x'), 'ok');
  await assert.rejects(() => withTimeout(new Promise(() => {}), 20, 'envio'), (e) => e.code === 'timeout');
  assert.equal(SEND_TIMEOUT_MS, 15000);
});

test('nextResubscribeDelay: backoff 2s → 5s → 15s com teto', () => {
  assert.deepEqual(COMMENT_RESUBSCRIBE_DELAYS, [2000, 5000, 15000]);
  assert.equal(nextResubscribeDelay(0), 2000);
  assert.equal(nextResubscribeDelay(1), 5000);
  assert.equal(nextResubscribeDelay(2), 15000);
  assert.equal(nextResubscribeDelay(9), 15000);
  assert.equal(nextResubscribeDelay(-1), 2000);
});

test('isSnapshotStale: sem snapshot há 60 s = listener travado', () => {
  assert.equal(COMMENT_STALE_MS, 60000);
  assert.equal(isSnapshotStale(null, NOW), false);
  assert.equal(isSnapshotStale(NOW - 59_000, NOW), false);
  assert.equal(isSnapshotStale(NOW - 61_000, NOW), true);
});

test('confirmedTotalCount: escrita pendente não entra no contador', () => {
  assert.equal(confirmedTotalCount([]), 0);
  assert.equal(confirmedTotalCount([{ repliesCount: 2 }, { repliesCount: 0, pending: true }, {}]), 4);
  assert.equal(confirmedTotalCount([{ pending: true }]), 0);
});

test('pendingSendMatches: mesmo texto e mesmo alvo de resposta reutilizam o id', () => {
  const pending = { id: 'c1', text: 'oi', replyTo: null };
  assert.equal(pendingSendMatches(pending, 'oi', null), true);
  assert.equal(pendingSendMatches(pending, '  oi  ', null), true); // texto aparado
  assert.equal(pendingSendMatches(pending, 'outro', null), false);
  assert.equal(pendingSendMatches(pending, 'oi', { commentId: 'x' }), false);
  assert.equal(pendingSendMatches({ id: 'c1', text: 'oi', replyTo: { commentId: 'x' } }, 'oi', { commentId: 'x' }), true);
  assert.equal(pendingSendMatches(null, 'oi', null), false);
  assert.equal(pendingSendMatches({ text: 'oi' }, 'oi', null), false); // sem id
});

test('sendComment aceita id opcional e o envio usa withTimeout (fonte)', () => {
  assert.match(src, /export async function sendComment\(\{ postId, text, replyTo = null, id = null \}\)/);
  assert.match(src, /fsM\.doc\(db, 'comments', postId, 'postComments', id\)/);
  assert.match(src, /withTimeout\(sendComment\(/);
  assert.match(src, /withTimeout\(commentsEnabled\(\)/);
  assert.match(src, /withTimeout\(checkSuspension\(/);
  assert.match(src, /commentExists\(\{ postId, commentId: state\.pendingSend\.id/);
  assert.match(src, /state\.pendingSend = \{ id: pendingId/);
  assert.match(src, /Não foi possível confirmar o envio/);
});

test('listener resiliente: erro re-assina com backoff; watchdog e online/visibility (fonte)', () => {
  assert.match(src, /scheduleResubscribe\(\)/);
  assert.match(src, /nextResubscribeDelay\(subAttempts\)/);
  assert.match(src, /isSnapshotStale\(state\.lastSnapshotAt\)/);
  assert.match(src, /window\.addEventListener\('online', onNet\)/);
  assert.match(src, /document\.addEventListener\('visibilitychange', onVisible\)/);
  assert.match(src, /refreshListOnce\(\)/);
  assert.match(src, /markStale\(\)/);
  assert.match(src, /noteSnapshot\(\)/);
  // Nenhum onSnapshot engole erro com () => {}: erro de autor/resposta/curtida
  // remove a assinatura para recriar, e o erro da lista/contador re-assina.
  assert.match(src, /state\.authorSubs\.delete\(uid\)/);
  assert.match(src, /state\.replySubs\.delete\(parentId\)/);
  assert.match(src, /state\.likeSubs\.delete\(path\)/);
  assert.equal(/onSnapshot\([\s\S]*?,\s*\(\) => \{\}\)/.test(src), false);
});

test('tile pendente: selo "Enviando…" e classe cm-pending; sem linha de metadados (fonte + CSS)', () => {
  assert.match(src, /cm-pending-badge/);
  assert.match(src, /const pending = doc\.pending === true/);
  assert.match(src, /size: parentId \? 28 : 36/);
  assert.match(src, /cm-tile--reply/);
  assert.equal(src.includes('authorMetaHtml'), false);
  assert.ok(css.includes('.cm-pending'));
  assert.ok(css.includes('.cm-pending-badge'));
  assert.ok(css.includes('.cm-tile--reply'));
  assert.ok(css.includes('.cm-stale'));
  assert.equal(css.includes('.cm-meta'), false);
  assert.match(css, /\.cm-tile\{display:flex;gap:22px/);
  assert.match(css, /\.cm-text\{color:#b0b0b0/);
  assert.match(css, /\.cm-replies\{margin-top:10px;padding-left:20px\}/);
});

test('fonte Roboto: --font com Roboto em primeiro e .prose sem serifa (CSS + shell)', () => {
  assert.match(css, /--font:'Roboto',system-ui/);
  assert.match(css, /\.prose\{font-family:var\(--font\);font-size:1rem;line-height:1\.5/);
  assert.match(indexHtml, /fonts\.googleapis\.com\/css2\?family=Roboto:wght@400;500;700;800;900/);
  assert.match(indexHtml, /fonts\.gstatic\.com/);
});

// ── Bug 2: expandir os comentários religa a aura do nome ───────────────────
test('toggle: ao expandir, re-registra os nomes animados (paintNameCanvases)', () => {
  // O relógio de name-style.js para quando nada está visível e a seção
  // nasce recolhida: sem este chamado, raios/partículas nunca voltavam.
  assert.match(src, /action === 'toggle'[\s\S]{0,400}?paintNameCanvases\(mountEl\)/);
  assert.match(src, /if \(state\.expanded\) paintNameCanvases\(mountEl\)/);
});

test('tile: avatar Premium usa pavKey(live) — assinatura expirada não mostra o avatar', () => {
  // O doc do comentário só guarda a chave gravada na publicação, sem
  // tier/expiração: o filtro tem que usar o users_xp ao vivo do autor.
  assert.match(src, /premiumAvatarId: pavKey\(live\)/);
  assert.equal(src.includes('premiumAvatarId: d.userEquippedPremiumAvatarId || null'), false);
});
