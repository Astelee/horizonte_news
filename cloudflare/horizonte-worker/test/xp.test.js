import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COMMENT_LIKE_XP, LEVEL_THRESHOLDS, READ_XP, SHARE_XP, COMMENT_XP, CHECKIN_BASE_XP, ONLINE_XP_PER_MINUTE, ONLINE_MAX_MINUTES_PER_HEARTBEAT, MISSION_DEFS, createXpHandlers, levelFromXp, computeCheckinStreaks, fortalezaParts } from '../src/xp.js';
import { createFirestore } from '../src/firestore.js';
import { sha256Hex } from '../src/util.js';
import { fakeFirestore } from './helpers.js';

const as = (uid) => ({ uid, claims: {} });
const code = (c) => (e) => e.code === c;

test('tabela de níveis do Worker = fórmula do app (round(35 × (n-1)^2.15))', () => {
  assert.equal(LEVEL_THRESHOLDS.length, 30);
  for (let level = 1; level <= 30; level++) {
    const expected = level <= 1 ? 0 : Math.round(35 * Math.pow(level - 1, 2.15));
    assert.equal(LEVEL_THRESHOLDS[level - 1], expected, `nível ${level}`);
  }
});

test('levelFromXp: limites de cada nível e teto em 30', () => {
  assert.equal(levelFromXp(0), 1);
  assert.equal(levelFromXp(34), 1);
  assert.equal(levelFromXp(35), 2);
  assert.equal(levelFromXp(154), 2);
  assert.equal(levelFromXp(155), 3);
  assert.equal(levelFromXp(689), 5);
  assert.equal(levelFromXp(48777), 29);
  assert.equal(levelFromXp(48778), 30);
  assert.equal(levelFromXp(10_000_000), 30);
});

function setup(extra = {}) {
  const fs = fakeFirestore({
    'comments/p1/postComments/c1': { userId: 'autor', text: 'oi' },
    'comments/p1/postComments/c1/replies/r1': { userId: 'autor', text: 'resp' },
    'comments/p1/postComments/c1/likes/curtidor': { likerUid: 'curtidor' },
    'comments/p1/postComments/c1/replies/r1/likes/curtidor': { likerUid: 'curtidor' },
    'users_xp/autor': { totalXp: 33, level: 1 },
    ...extra,
  });
  return { fs, h: createXpHandlers({ fs, now: () => Date.parse('2026-11-03T12:00:00Z') }) };
}

test('curtida recebida: +5 XP, nível recalculado junto e registro no livro-razão', async () => {
  const { fs, h } = setup();
  const r = await h.like(as('curtidor'), { postId: 'p1', commentId: 'c1' });
  assert.deepEqual(r, { ok: true, credited: true, xp: COMMENT_LIKE_XP });
  const author = fs.docs.get('users_xp/autor');
  assert.equal(author.totalXp, 38);
  assert.equal(author.level, 2); // 33 → 38 cruza o nível 2 (35 XP)
  const ledgerId = await sha256Hex('likexp|p1|c1|-|curtidor');
  assert.equal(fs.docs.get(`xp_ledger/${ledgerId}`).likerUid, 'curtidor');
});

test('mesma curtida nunca paga duas vezes — nem curtir, descurtir e curtir de novo', async () => {
  const { fs, h } = setup();
  await h.like(as('curtidor'), { postId: 'p1', commentId: 'c1' });
  const again = await h.like(as('curtidor'), { postId: 'p1', commentId: 'c1' });
  assert.deepEqual(again, { ok: true, credited: false, reason: 'already_credited' });
  fs.docs.delete('comments/p1/postComments/c1/likes/curtidor'); // descurtiu
  fs.docs.set('comments/p1/postComments/c1/likes/curtidor', { likerUid: 'curtidor' }); // curtiu de novo
  await h.like(as('curtidor'), { postId: 'p1', commentId: 'c1' });
  assert.equal(fs.docs.get('users_xp/autor').totalXp, 38);
});

test('curtida em resposta usa o autor da resposta e uma trava própria', async () => {
  const { fs, h } = setup();
  const r = await h.like(as('curtidor'), { postId: 'p1', commentId: 'c1', replyId: 'r1' });
  assert.equal(r.credited, true);
  // a curtida no comentário-raiz é OUTRA curtida: também paga uma vez
  await h.like(as('curtidor'), { postId: 'p1', commentId: 'c1' });
  assert.equal(fs.docs.get('users_xp/autor').totalXp, 43);
});

test('recusa: sem curtida real, auto-curtida, comentário inexistente, ids inválidos', async () => {
  const { fs, h } = setup();
  await assert.rejects(() => h.like(as('intruso'), { postId: 'p1', commentId: 'c1' }), code('like_not_found'));
  await assert.rejects(() => h.like(as('curtidor'), { postId: 'p1', commentId: 'nao-existe' }), code('not_found'));
  await assert.rejects(() => h.like(as('curtidor'), { postId: 'p1/../x', commentId: 'c1' }), code('invalid_request'));
  await assert.rejects(() => h.like(as('curtidor'), {}), code('invalid_request'));
  fs.docs.set('comments/p1/postComments/c1/likes/autor', {});
  assert.deepEqual(await h.like(as('autor'), { postId: 'p1', commentId: 'c1' }), { ok: true, credited: false, reason: 'self' });
  assert.equal(fs.docs.get('users_xp/autor').totalXp, 33);
});

test('override de nível do admin: soma o XP mas não mexe no nível', async () => {
  const { fs, h } = setup({ 'users_xp/autor': { totalXp: 4944, level: 11, adminOverrideActive: true } });
  await h.like(as('curtidor'), { postId: 'p1', commentId: 'c1' });
  assert.equal(fs.docs.get('users_xp/autor').totalXp, 4949);
  assert.equal(fs.docs.get('users_xp/autor').level, 11);
});

test('autor sem documento de XP: não credita e não cria o livro-razão', async () => {
  const { fs, h } = setup();
  fs.docs.delete('users_xp/autor');
  const r = await h.like(as('curtidor'), { postId: 'p1', commentId: 'c1' });
  assert.deepEqual(r, { ok: true, credited: false, reason: 'author_missing' });
  assert.equal([...fs.docs.keys()].some((k) => k.startsWith('xp_ledger/')), false);
});

// ── Cliente REST da transação (Firestore real) ─────────────────────────

function restFirestore(handler) {
  const calls = [];
  const fsClient = createFirestore({
    projectId: 'p',
    getToken: async () => 'tok',
    fetchImpl: async (url, init) => {
      const body = init.body ? JSON.parse(init.body) : undefined;
      calls.push({ url, body });
      return handler(url, body, calls.length);
    },
  });
  return { fsClient, calls };
}
const jsonRes = (status, data) => ({ ok: status < 300, status, json: async () => data, text: async () => JSON.stringify(data) });

test('runTransaction REST: begin → batchGet → commit com pré-condições', async () => {
  const { fsClient, calls } = restFirestore((url) => {
    if (url.endsWith(':beginTransaction')) return jsonRes(200, { transaction: 'TX1' });
    if (url.endsWith(':batchGet')) {
      return jsonRes(200, [{ found: { name: 'projects/p/databases/(default)/documents/users_xp/a', fields: { totalXp: { integerValue: '10' } }, updateTime: 't' } }]);
    }
    if (url.endsWith(':commit')) return jsonRes(200, {});
    return jsonRes(500, {});
  });
  const r = await fsClient.runTransaction(['users_xp/a'], (docs) => {
    assert.equal(docs['users_xp/a'].totalXp, 10);
    return [
      { type: 'update', path: 'users_xp/a', data: { totalXp: 15 }, mustExist: true },
      { type: 'create', path: 'xp_ledger/x', data: { kind: 'k' } },
    ];
  });
  assert.equal(r.committed, true);
  const commit = calls.find((c) => c.url.endsWith(':commit')).body;
  assert.equal(commit.transaction, 'TX1');
  assert.deepEqual(commit.writes[0].updateMask, { fieldPaths: ['totalXp'] });
  assert.deepEqual(commit.writes[0].currentDocument, { exists: true });
  assert.deepEqual(commit.writes[1].currentDocument, { exists: false });
  assert.equal(commit.writes[0].update.name, 'projects/p/databases/(default)/documents/users_xp/a');
  assert.equal(commit.writes[0].update.fields.totalXp.integerValue, '15');
});

test('runTransaction REST: ALREADY_EXISTS vira 409; ABORTED tenta de novo', async () => {
  let commits = 0;
  const { fsClient } = restFirestore((url) => {
    if (url.endsWith(':beginTransaction')) return jsonRes(200, { transaction: 'TX' });
    if (url.endsWith(':batchGet')) return jsonRes(200, [{ missing: 'projects/p/databases/(default)/documents/users_xp/a' }]);
    commits++;
    return commits === 1
      ? jsonRes(409, { error: { status: 'ABORTED' } })
      : jsonRes(409, { error: { status: 'ALREADY_EXISTS' } });
  });
  await assert.rejects(
    () => fsClient.runTransaction(['users_xp/a'], () => [{ type: 'create', path: 'xp_ledger/x', data: {} }]),
    (e) => e.status === 409 && e.code === 'already_exists',
  );
  assert.equal(commits, 2);
});

test('runTransaction REST: sem escritas não faz commit', async () => {
  const { fsClient, calls } = restFirestore((url) => (url.endsWith(':beginTransaction') ? jsonRes(200, { transaction: 'T' }) : jsonRes(200, [])));
  const r = await fsClient.runTransaction(['users_xp/a'], () => null);
  assert.equal(r.committed, false);
  assert.equal(calls.some((c) => c.url.endsWith(':commit')), false);
});
// ── Novos endpoints de XP (read / share / comment / checkin / recover) ──

function setupXp(extra = {}, nowMs = Date.parse('2026-12-09T12:00:00Z')) {
  let clock = nowMs;
  const fs = fakeFirestore({
    'noticias/p1': { status: 'publicado', titulo: 'Matéria' },
    'noticias/rascunho': { status: 'rascunho' },
    'users_xp/u1': { totalXp: 0, level: 1 },
    'comments/p1/postComments/c1': { userId: 'u1', text: 'oi' },
    'comments/p1/postComments/c1/replies/r1': { userId: 'u1', text: 'resp' },
    'comments/p1/postComments/c2': { userId: 'outro', text: 'de outro' },
    ...extra,
  });
  return { fs, h: createXpHandlers({ fs, now: () => clock }), setNow: (ms) => { clock = ms; } };
}

function checkinSeed(days, extra = {}) {
  const seed = {};
  for (const d of days) seed[`users_xp/u1/checkins/${d}`] = { status: 'done', xpAwarded: 10 };
  return { ...seed, ...extra };
}

function decDays(from, to) {
  const out = [];
  for (let d = from; d <= to; d++) out.push(`2026-12-${String(d).padStart(2, '0')}`);
  return out;
}

function febDays(from, to) {
  const out = [];
  for (let d = from; d <= to; d++) out.push(`2027-02-${String(d).padStart(2, '0')}`);
  return out;
}

test('fake list(): retorna docs diretamente sob a coleção em qualquer profundidade', async () => {
  const { fs } = setupXp(checkinSeed(['2026-12-07', '2026-12-08']));
  const list = await fs.list('users_xp/u1/checkins');
  assert.deepEqual(list.map((d) => d.id).sort(), ['2026-12-07', '2026-12-08']);
  assert.deepEqual(await fs.list('users_xp'), [{ id: 'u1', totalXp: 0, level: 1 }]);
});

test('leitura: +5 XP, nível recalculado, contadores e livro-razão', async () => {
  const { fs, h } = setupXp({ 'users_xp/u1': { totalXp: 33, level: 1 } });
  const r = await h.read(as('u1'), { postId: 'p1' });
  assert.deepEqual(r, { ok: true, credited: true, xp: READ_XP });
  const user = fs.docs.get('users_xp/u1');
  assert.equal(user.totalXp, 38);
  assert.equal(user.level, 2); // 33 → 38 cruza o nível 2 (35 XP)
  assert.equal(user.stats.articlesRead, 1);
  assert.deepEqual(user.stats.articlesReadIds, ['p1']);
  assert.equal(user.dailyMissions.articlesRead, 1);
  assert.ok(user.lastActivity instanceof Date);
  const ledgerId = await sha256Hex('readxp|p1|u1');
  assert.equal(fs.docs.get(`xp_ledger/${ledgerId}`).kind, 'article_read');
});

test('leitura: segunda vez no mesmo post não paga de novo', async () => {
  const { fs, h } = setupXp();
  await h.read(as('u1'), { postId: 'p1' });
  const again = await h.read(as('u1'), { postId: 'p1' });
  assert.deepEqual(again, { ok: true, credited: false, reason: 'already_credited' });
  assert.equal(fs.docs.get('users_xp/u1').totalXp, 5);
  assert.equal(fs.docs.get('users_xp/u1').stats.articlesRead, 1);
});

test('leitura: post inexistente, rascunho, id inválido e usuário sem doc', async () => {
  const { fs, h } = setupXp();
  await assert.rejects(() => h.read(as('u1'), { postId: 'nao-existe' }), code('not_found'));
  await assert.rejects(() => h.read(as('u1'), { postId: 'rascunho' }), code('not_found'));
  await assert.rejects(() => h.read(as('u1'), { postId: 'p1/../x' }), code('invalid_request'));
  await assert.rejects(() => h.read(as('u1'), {}), code('invalid_request'));
  fs.docs.delete('users_xp/u1');
  const r = await h.read(as('u1'), { postId: 'p1' });
  assert.deepEqual(r, { ok: true, credited: false, reason: 'user_missing' });
  assert.equal([...fs.docs.keys()].some((k) => k.startsWith('xp_ledger/')), false);
});

test('leitura: multiplicadores — tier Premium × evento de XP', async () => {
  const event = {
    'app_config/global': {
      xpEventEnabled: true,
      xpEventMultiplier: 3,
      xpEventStartsAt: new Date('2026-12-01T00:00:00Z'),
      xpEventEndsAt: new Date('2026-12-31T00:00:00Z'),
    },
  };
  // pro (2x) × evento (3x) = 30
  const a = setupXp({ 'users_xp/u1': { totalXp: 0, level: 1, premiumTier: 'pro', premiumExpiresAt: new Date('2027-01-01T00:00:00Z') }, ...event });
  assert.deepEqual(await a.h.read(as('u1'), { postId: 'p1' }), { ok: true, credited: true, xp: 30 });
  // ultra (8x) sem evento = 40
  const b = setupXp({ 'users_xp/u1': { totalXp: 0, level: 1, premiumTier: 'ultra', premiumExpiresAt: new Date('2027-01-01T00:00:00Z') } });
  assert.deepEqual(await b.h.read(as('u1'), { postId: 'p1' }), { ok: true, credited: true, xp: 40 });
  // premium expirado volta a 1x, mesmo com evento ativo
  const c = setupXp({ 'users_xp/u1': { totalXp: 0, level: 1, premiumTier: 'pro', premiumExpiresAt: new Date('2026-12-01T00:00:00Z') }, ...event });
  assert.deepEqual(await c.h.read(as('u1'), { postId: 'p1' }), { ok: true, credited: true, xp: 15 });
  // evento ainda não começou: só o tier (pro = 2x)
  const d = setupXp({
    'users_xp/u1': { totalXp: 0, level: 1, premiumTier: 'pro', premiumExpiresAt: new Date('2027-01-01T00:00:00Z') },
    'app_config/global': { xpEventEnabled: true, xpEventMultiplier: 2, xpEventStartsAt: new Date('2026-12-10T00:00:00Z') },
  });
  assert.deepEqual(await d.h.read(as('u1'), { postId: 'p1' }), { ok: true, credited: true, xp: 10 });
  // multiplicador do evento fora de 2..3 é limitado (9 → 3)
  const e = setupXp({
    'users_xp/u1': { totalXp: 0, level: 1 },
    'app_config/global': { xpEventEnabled: true, xpEventMultiplier: 9, xpEventStartsAt: new Date('2026-12-01T00:00:00Z') },
  });
  assert.deepEqual(await e.h.read(as('u1'), { postId: 'p1' }), { ok: true, credited: true, xp: 15 });
});

test('leitura: falha ao ler app_config/global assume evento 1x', async () => {
  const { fs, h } = setupXp({ 'users_xp/u1': { totalXp: 0, level: 1, premiumTier: 'pro', premiumExpiresAt: new Date('2027-01-01T00:00:00Z') } });
  const flaky = {
    ...fs,
    get: async (p) => {
      if (p === 'app_config/global') throw new Error('firestore fora do ar');
      return fs.get(p);
    },
  };
  const h2 = createXpHandlers({ fs: flaky, now: () => Date.parse('2026-12-09T12:00:00Z') });
  assert.deepEqual(await h2.read(as('u1'), { postId: 'p1' }), { ok: true, credited: true, xp: 10 });
  void h;
});

test('compartilhamento: +15 XP, contadores e registro em post_shares', async () => {
  const { fs, h } = setupXp();
  const r = await h.share(as('u1'), { postId: 'p1' });
  assert.deepEqual(r, { ok: true, credited: true, xp: SHARE_XP });
  const user = fs.docs.get('users_xp/u1');
  assert.equal(user.totalXp, 15);
  assert.equal(user.stats.articlesShared, 1);
  assert.deepEqual(user.stats.articlesSharedIds, ['p1']);
  assert.equal(user.dailyMissions.articlesShared, 1);
  const shares = fs.docs.get('post_shares/p1');
  assert.equal(shares.totalShares, 1);
  assert.equal(shares.postId, 'p1');
  assert.ok(shares.lastSharedAt instanceof Date);
  assert.equal(fs.docs.get('post_shares/p1/sharers/u1').userId, 'u1');
  const ledgerId = await sha256Hex('sharexp|p1|u1');
  assert.equal(fs.docs.get(`xp_ledger/${ledgerId}`).kind, 'article_share');
});

test('compartilhamento: dentro de 30 s não conta de novo (cooldown); depois, conta sem pagar XP', async () => {
  const t0 = Date.parse('2026-12-09T12:00:00Z');
  const { fs, h, setNow } = setupXp({}, t0);
  await h.share(as('u1'), { postId: 'p1' });
  setNow(t0 + 10_000);
  const fast = await h.share(as('u1'), { postId: 'p1' });
  assert.deepEqual(fast, { ok: true, credited: false, reason: 'cooldown' });
  assert.equal(fs.docs.get('post_shares/p1').totalShares, 1);
  assert.equal(fs.docs.get('users_xp/u1').totalXp, 15);
  setNow(t0 + 31_000);
  const slow = await h.share(as('u1'), { postId: 'p1' });
  assert.deepEqual(slow, { ok: true, credited: false, reason: 'already_credited' });
  assert.equal(fs.docs.get('post_shares/p1').totalShares, 2);
  assert.equal(fs.docs.get('users_xp/u1').totalXp, 15);
  assert.equal(fs.docs.get('users_xp/u1').stats.articlesShared, 1);
});

test('compartilhamento: post inexistente/rascunho e usuário sem doc', async () => {
  const { fs, h } = setupXp();
  await assert.rejects(() => h.share(as('u1'), { postId: 'nao-existe' }), code('not_found'));
  await assert.rejects(() => h.share(as('u1'), { postId: 'rascunho' }), code('not_found'));
  fs.docs.delete('users_xp/u1');
  assert.deepEqual(await h.share(as('u1'), { postId: 'p1' }), { ok: true, credited: false, reason: 'user_missing' });
  assert.equal(fs.docs.has('post_shares/p1'), false);
});

test('comentário: +20 XP, contadores e trava por comentário', async () => {
  const { fs, h } = setupXp();
  const r = await h.comment(as('u1'), { postId: 'p1', commentId: 'c1' });
  assert.deepEqual(r, { ok: true, credited: true, xp: COMMENT_XP });
  const user = fs.docs.get('users_xp/u1');
  assert.equal(user.totalXp, 20);
  assert.equal(user.stats.commentsPosted, 1);
  assert.equal(user.dailyMissions.commentsPosted, 1);
  const again = await h.comment(as('u1'), { postId: 'p1', commentId: 'c1' });
  assert.deepEqual(again, { ok: true, credited: false, reason: 'already_credited' });
  assert.equal(fs.docs.get('users_xp/u1').totalXp, 20);
  // resposta é outro comentário: também paga uma vez
  assert.deepEqual(await h.comment(as('u1'), { postId: 'p1', commentId: 'c1', replyId: 'r1' }), { ok: true, credited: true, xp: COMMENT_XP });
  assert.equal(fs.docs.get('users_xp/u1').totalXp, 40);
  assert.equal(fs.docs.get('users_xp/u1').stats.commentsPosted, 2);
});

test('comentário: inexistente, de outro autor, ids inválidos e usuário sem doc', async () => {
  const { fs, h } = setupXp();
  await assert.rejects(() => h.comment(as('u1'), { postId: 'p1', commentId: 'nao-existe' }), code('not_found'));
  await assert.rejects(() => h.comment(as('u1'), { postId: 'p1', commentId: 'c1', replyId: 'nao-existe' }), code('not_found'));
  await assert.rejects(
    () => h.comment(as('u1'), { postId: 'p1', commentId: 'c2' }),
    (e) => e.status === 403 && e.code === 'not_author',
  );
  await assert.rejects(() => h.comment(as('u1'), { postId: 'p1', commentId: 'c1/../x' }), code('invalid_request'));
  fs.docs.delete('users_xp/u1');
  assert.deepEqual(await h.comment(as('u1'), { postId: 'p1', commentId: 'c1' }), { ok: true, credited: false, reason: 'user_missing' });
});

test('comentário: override de nível do admin soma o XP sem mexer no nível', async () => {
  const { fs, h } = setupXp({ 'users_xp/u1': { totalXp: 4944, level: 11, adminOverrideActive: true } });
  await h.comment(as('u1'), { postId: 'p1', commentId: 'c1' });
  assert.equal(fs.docs.get('users_xp/u1').totalXp, 4964);
  assert.equal(fs.docs.get('users_xp/u1').level, 11);
});

test('computeCheckinStreaks: vazio, quebra na virada de mês e buraco na sequência', () => {
  assert.deepEqual(computeCheckinStreaks({}, { y: 2026, m: 12, d: 9 }), { current: 0, longest: 0, lastDate: null, firstDate: null, totalDays: 0, recoveredDays: 0 });
  // dia 1 não emenda com o dia 31 do mês anterior
  const virada = computeCheckinStreaks({ '2026-11-30': 'done', '2026-12-01': 'done' }, { y: 2026, m: 12, d: 1 });
  assert.equal(virada.current, 1);
  assert.equal(virada.longest, 1);
  // buraco: 01, 02 e 05 — atual é 1, recorde é 2
  const buraco = computeCheckinStreaks({ '2026-12-01': 'done', '2026-12-02': 'done', '2026-12-05': 'done' }, { y: 2026, m: 12, d: 5 });
  assert.equal(buraco.current, 1);
  assert.equal(buraco.longest, 2);
  // 'recovered' conta igual a 'done'
  const rec = computeCheckinStreaks({ '2026-12-07': 'recovered', '2026-12-08': 'done', '2026-12-09': 'done' }, { y: 2026, m: 12, d: 9 });
  assert.equal(rec.current, 3);
  assert.equal(rec.longest, 3);
  assert.equal(rec.recoveredDays, 1);
});

test('check-in: primeiro dia — 10 XP, streak 1, sem recompensa', async () => {
  const { fs, h } = setupXp();
  const r = await h.checkin(as('u1'), { date: '2026-12-09' });
  assert.deepEqual(r, { ok: true, credited: true, xp: 10, baseXp: CHECKIN_BASE_XP, bonusXp: 0, streak: 1, reward: null });
  const doc = fs.docs.get('users_xp/u1/checkins/2026-12-09');
  assert.equal(doc.status, 'done');
  assert.equal(doc.xpAwarded, 10);
  assert.ok(doc.timestamp instanceof Date);
  const user = fs.docs.get('users_xp/u1');
  assert.equal(user.totalXp, 10);
  assert.equal(user.checkinStreak, 1);
  assert.equal(user.longestCheckinStreak, 1);
  assert.equal(user.lastCheckinDate, '2026-12-09');
  assert.equal(user.checkinFirstDate, '2026-12-09');
  const ledgerId = await sha256Hex('checkinexp|u1|2026-12-09');
  assert.equal(fs.docs.get(`xp_ledger/${ledgerId}`).kind, 'checkin');
});

test('check-in: já feito hoje não paga de novo', async () => {
  const { fs, h } = setupXp();
  await h.checkin(as('u1'), { date: '2026-12-09' });
  assert.deepEqual(await h.checkin(as('u1'), { date: '2026-12-09' }), { ok: true, credited: false, reason: 'already_done' });
  assert.equal(fs.docs.get('users_xp/u1').totalXp, 10);
  // nem quando o doc já existia antes (histórico)
  const seeded = setupXp(checkinSeed(['2026-12-09'], { 'users_xp/u1': { totalXp: 10, level: 1, checkinStreak: 1 } }));
  assert.deepEqual(await seeded.h.checkin(as('u1'), { date: '2026-12-09' }), { ok: true, credited: false, reason: 'already_done' });
});

test('check-in: tolerância de ±1 dia do relógio do servidor; fora disso é clock_invalid', async () => {
  const { h } = setupXp();
  assert.deepEqual(await h.checkin(as('u1'), { date: '2026-12-07' }), { ok: true, credited: false, reason: 'clock_invalid' });
  assert.deepEqual(await h.checkin(as('u1'), { date: '2026-12-11' }), { ok: true, credited: false, reason: 'clock_invalid' });
  // ontem e amanhã (fuso do cliente) são aceitos como "hoje"
  const ontem = setupXp();
  assert.equal((await ontem.h.checkin(as('u1'), { date: '2026-12-08' })).credited, true);
  const amanha = setupXp();
  assert.equal((await amanha.h.checkin(as('u1'), { date: '2026-12-10' })).credited, true);
});

test('check-in: datas inválidas → 400; usuário sem doc → user_missing', async () => {
  const { fs, h } = setupXp();
  for (const bad of ['2026-13-01', '2026-02-30', '09/12/2026', '2026-12-9', '', undefined]) {
    await assert.rejects(() => h.checkin(as('u1'), { date: bad }), code('invalid_request'));
  }
  fs.docs.delete('users_xp/u1');
  assert.deepEqual(await h.checkin(as('u1'), { date: '2026-12-09' }), { ok: true, credited: false, reason: 'user_missing' });
  assert.equal(fs.docs.has('users_xp/u1/checkins/2026-12-09'), false);
});

test('check-in: 3º dia seguido — bônus de marco +15 e recompensa Faísca', async () => {
  const { fs, h } = setupXp(checkinSeed(['2026-12-07', '2026-12-08'], {
    'users_xp/u1': { totalXp: 20, level: 1, checkinStreak: 2, longestCheckinStreak: 2, lastCheckinDate: '2026-12-08', checkinFirstDate: '2026-12-07' },
  }));
  const r = await h.checkin(as('u1'), { date: '2026-12-09' });
  assert.deepEqual(r, { ok: true, credited: true, xp: 25, baseXp: 10, bonusXp: 15, streak: 3, reward: { id: 'checkin_faisca', name: 'Faísca' } });
  const user = fs.docs.get('users_xp/u1');
  assert.equal(user.totalXp, 45);
  assert.equal(user.checkinStreak, 3);
  assert.equal(user.longestCheckinStreak, 3);
  assert.equal(user.checkinFirstDate, '2026-12-07');
});

test('check-in: dia 1 do mês não emenda com o dia 31 do mês anterior', async () => {
  const { fs, h } = setupXp(checkinSeed(['2026-11-30'], {
    'users_xp/u1': { totalXp: 10, level: 1, checkinStreak: 1, longestCheckinStreak: 1, lastCheckinDate: '2026-11-30', checkinFirstDate: '2026-11-30' },
  }), Date.parse('2026-12-01T12:00:00Z'));
  const r = await h.checkin(as('u1'), { date: '2026-12-01' });
  assert.deepEqual(r, { ok: true, credited: true, xp: 10, baseXp: 10, bonusXp: 0, streak: 1, reward: null });
  assert.equal(fs.docs.get('users_xp/u1').longestCheckinStreak, 1);
});

test('check-in: mês inteiro em dezembro — Sol do Horizonte (+350) e conquista', async () => {
  const { fs, h } = setupXp(checkinSeed(decDays(1, 30), {
    'users_xp/u1': { totalXp: 300, level: 3, checkinStreak: 30, longestCheckinStreak: 30, lastCheckinDate: '2026-12-30', checkinFirstDate: '2026-12-01' },
  }), Date.parse('2026-12-31T12:00:00Z'));
  const r = await h.checkin(as('u1'), { date: '2026-12-31' });
  assert.deepEqual(r, { ok: true, credited: true, xp: 360, baseXp: 10, bonusXp: 350, streak: 31, reward: { id: 'checkin_sol_do_horizonte', name: 'Sol do Horizonte' } });
  const user = fs.docs.get('users_xp/u1');
  assert.equal(user.checkinStreak, 31);
  assert.equal(user.longestCheckinStreak, 31);
  assert.ok(user.achievements.includes('checkin_month_complete'));
});

test('check-in: último dia de fevereiro (28 dias) também é o marco máximo', async () => {
  const { fs, h } = setupXp(checkinSeed(febDays(1, 27), {
    'users_xp/u1': { totalXp: 270, level: 3, checkinStreak: 27, longestCheckinStreak: 27, lastCheckinDate: '2027-02-27', checkinFirstDate: '2027-02-01' },
  }), Date.parse('2027-02-28T12:00:00Z'));
  const r = await h.checkin(as('u1'), { date: '2027-02-28' });
  assert.deepEqual(r, { ok: true, credited: true, xp: 360, baseXp: 10, bonusXp: 350, streak: 28, reward: { id: 'checkin_sol_do_horizonte', name: 'Sol do Horizonte' } });
  assert.ok(fs.docs.get('users_xp/u1').achievements.includes('checkin_month_complete'));
});

test('recover: dia perdido válido — 10 XP, sem bônus, sequência recomposta', async () => {
  const { fs, h } = setupXp(checkinSeed(['2026-12-07', '2026-12-08'], {
    'users_xp/u1': { totalXp: 20, level: 1, checkinStreak: 2, longestCheckinStreak: 2, lastCheckinDate: '2026-12-08', checkinFirstDate: '2026-12-07' },
  }));
  const r = await h.recover(as('u1'), { date: '2026-12-06', today: '2026-12-09' });
  assert.deepEqual(r, { ok: true, credited: true, xp: 10, streak: 3 });
  const doc = fs.docs.get('users_xp/u1/checkins/2026-12-06');
  assert.equal(doc.status, 'recovered');
  assert.equal(doc.xpAwarded, 10);
  const user = fs.docs.get('users_xp/u1');
  assert.equal(user.totalXp, 30);
  assert.equal(user.checkinStreak, 3);
  assert.equal(user.longestCheckinStreak, 3);
  assert.equal(user.lastCheckinDate, '2026-12-08'); // só avança
  assert.equal(user.checkinFirstDate, '2026-12-06'); // só recua
  const ledgerId = await sha256Hex('checkinrecxp|u1|2026-12-06');
  assert.equal(fs.docs.get(`xp_ledger/${ledgerId}`).kind, 'checkin_recover');
});

test('recover: já recuperado / já feito, hoje, futuro e mês anterior', async () => {
  const { fs, h } = setupXp(checkinSeed(['2026-12-07', '2026-12-08'], {
    'users_xp/u1': { totalXp: 20, level: 1, checkinStreak: 2, longestCheckinStreak: 2, lastCheckinDate: '2026-12-08', checkinFirstDate: '2026-12-07' },
  }));
  assert.deepEqual(await h.recover(as('u1'), { date: '2026-12-07', today: '2026-12-09' }), { ok: true, credited: false, reason: 'already_done' });
  assert.deepEqual(await h.recover(as('u1'), { date: '2026-12-09', today: '2026-12-09' }), { ok: true, credited: false, reason: 'invalid_day' });
  assert.deepEqual(await h.recover(as('u1'), { date: '2026-12-10', today: '2026-12-09' }), { ok: true, credited: false, reason: 'invalid_day' });
  assert.deepEqual(await h.recover(as('u1'), { date: '2026-11-30', today: '2026-12-09' }), { ok: true, credited: false, reason: 'invalid_day' });
  assert.deepEqual(await h.recover(as('u1'), { date: '2026-12-06', today: '2026-12-09' }), { ok: true, credited: true, xp: 10, streak: 3 });
  assert.deepEqual(await h.recover(as('u1'), { date: '2026-12-06', today: '2026-12-09' }), { ok: true, credited: false, reason: 'already_done' });
  assert.equal(fs.docs.get('users_xp/u1').totalXp, 30);
});

test('recover: today fora da tolerância → clock_invalid; datas inválidas → 400', async () => {
  const { fs, h } = setupXp();
  assert.deepEqual(await h.recover(as('u1'), { date: '2026-12-06', today: '2026-12-07' }), { ok: true, credited: false, reason: 'clock_invalid' });
  assert.deepEqual(await h.recover(as('u1'), { date: '2026-12-06', today: '2026-12-11' }), { ok: true, credited: false, reason: 'clock_invalid' });
  for (const bad of [{ date: '2026-02-30', today: '2026-12-09' }, { date: '2026-12-06', today: '09/12/2026' }, { today: '2026-12-09' }]) {
    await assert.rejects(() => h.recover(as('u1'), bad), code('invalid_request'));
  }
  fs.docs.delete('users_xp/u1');
  assert.deepEqual(await h.recover(as('u1'), { date: '2026-12-06', today: '2026-12-09' }), { ok: true, credited: false, reason: 'user_missing' });
});

// ── Tempo online (portal) ──────────────────────────────────────────────────

test('fortalezaParts: "hoje" é America/Fortaleza, não UTC', () => {
  // 02:00 UTC = 23:00 do dia anterior em Fortaleza; 03:00 UTC = 00:00 do dia.
  assert.deepEqual(fortalezaParts(Date.parse('2026-12-09T02:00:00Z')), { dateKey: '2026-12-08', hour: '23', minute: '00' });
  assert.deepEqual(fortalezaParts(Date.parse('2026-12-09T03:00:00Z')), { dateKey: '2026-12-09', hour: '00', minute: '00' });
  assert.deepEqual(fortalezaParts(Date.parse('2026-12-09T12:34:00Z')), { dateKey: '2026-12-09', hour: '09', minute: '34' });
});

test('online: 2 XP/min, teto de 10 min por batimento', () => {
  assert.equal(ONLINE_XP_PER_MINUTE, 2);
  assert.equal(ONLINE_MAX_MINUTES_PER_HEARTBEAT, 10);
});

test('online: primeiro batimento ancora o relógio, crédito 0, sem ledger', async () => {
  const { fs, h } = setupXp();
  const r = await h.online(as('u1'), {});
  assert.deepEqual(r, { ok: true, credited: false, reason: 'initialized', xp: 0, minutes: 0, totalXp: 0, level: 1, totalSecondsOnline: 0 });
  const user = fs.docs.get('users_xp/u1');
  assert.deepEqual(user.onlineSync, { lastAtMs: Date.parse('2026-12-09T12:00:00Z'), lastTotalSeconds: 0 });
  assert.equal(user.lastMissionReset, '2026-12-09');
  assert.equal([...fs.docs.keys()].some((k) => k.startsWith('xp_ledger/')), false);
});

test('online: segundo batimento após 60 s credita 2 XP / 1 min', async () => {
  const { fs, h, setNow } = setupXp();
  await h.online(as('u1'), {});
  setNow(Date.parse('2026-12-09T12:01:00Z'));
  const r = await h.online(as('u1'), {});
  assert.deepEqual(r, { ok: true, credited: true, xp: 2, minutes: 1, totalXp: 2, level: 1, totalSecondsOnline: 60 });
  const user = fs.docs.get('users_xp/u1');
  assert.equal(user.totalSecondsOnline, 60);
  assert.equal(user.dailyMissions.minutesOnline, 1);
  const ledgerId = await sha256Hex('onlinexp|u1|2026-12-09|09:01');
  const ledger = fs.docs.get(`xp_ledger/${ledgerId}`);
  assert.equal(ledger.kind, 'online');
  assert.equal(ledger.minutes, 1);
  assert.equal(ledger.xp, 2);
});

test('online: segundos creditados pelo app no intervalo são descontados', async () => {
  const { fs, h, setNow } = setupXp();
  await h.online(as('u1'), {});
  // O app creditou 90 s no intervalo (totalSecondsOnline 0 → 90).
  fs.docs.get('users_xp/u1').totalSecondsOnline = 90;
  setNow(Date.parse('2026-12-09T12:02:00Z')); // 120 s desde o 1º batimento
  const r = await h.online(as('u1'), {});
  assert.deepEqual(r, { ok: true, credited: false, reason: 'no_time', xp: 0, minutes: 0, totalXp: 0, level: 1, totalSecondsOnline: 90 });
  // Com 60 s líquidos o portal credita 1 min, sem contar os do app.
  setNow(Date.parse('2026-12-09T12:03:00Z')); // +60 s, app parado
  const r2 = await h.online(as('u1'), {});
  assert.equal(r2.credited, true);
  assert.equal(r2.minutes, 1);
  assert.equal(r2.totalSecondsOnline, 150); // 90 do app + 60 do portal
});

test('online: sem minuto completo, o relógio avança sem criar ledger', async () => {
  const { fs, h, setNow } = setupXp();
  await h.online(as('u1'), {});
  setNow(Date.parse('2026-12-09T12:00:30Z'));
  const r = await h.online(as('u1'), {});
  assert.deepEqual(r, { ok: true, credited: false, reason: 'no_time', xp: 0, minutes: 0, totalXp: 0, level: 1, totalSecondsOnline: 0 });
  assert.equal(fs.docs.get('users_xp/u1').onlineSync.lastAtMs, Date.parse('2026-12-09T12:00:30Z'));
  assert.equal([...fs.docs.keys()].some((k) => k.startsWith('xp_ledger/')), false);
});

test('online: teto de 10 min por batimento (gap offline não acumula)', async () => {
  const { fs, h, setNow } = setupXp();
  await h.online(as('u1'), {});
  setNow(Date.parse('2026-12-09T13:00:00Z')); // 60 min depois (aba oculta)
  const r = await h.online(as('u1'), {});
  assert.deepEqual(r, { ok: true, credited: true, xp: 20, minutes: 10, totalXp: 20, level: 1, totalSecondsOnline: 600 });
});

test('online: ledger duplicado no mesmo minuto não paga 2×', async () => {
  const { fs, h, setNow } = setupXp();
  await h.online(as('u1'), {});
  setNow(Date.parse('2026-12-09T12:01:30Z')); // +90 s → 1 min, bucket 09:01
  const r1 = await h.online(as('u1'), {});
  assert.equal(r1.credited, true);
  // Batimento concorrente com leitura defasada: lastAtMs antigo (3,5 min)
  // e 60 s creditados pelo app no intervalo — ainda restam 2 min líquidos
  // no mesmo minuto de parede do ledger já criado (09:01).
  fs.docs.get('users_xp/u1').onlineSync = { lastAtMs: Date.parse('2026-12-09T11:58:00Z'), lastTotalSeconds: 0 };
  const r2 = await h.online(as('u1'), {});
  assert.deepEqual(r2, { ok: true, credited: false, reason: 'already_credited', xp: 0, minutes: 0, totalXp: 2, level: 1, totalSecondsOnline: 60 });
  assert.equal(fs.docs.get('users_xp/u1').totalXp, 2);
  assert.equal(fs.docs.get('users_xp/u1').dailyMissions.minutesOnline, 1);
});

test('online: sem multiplicador PRO/ULTRA nem evento (2 XP/min sempre)', async () => {
  const { fs, h, setNow } = setupXp({
    'users_xp/u1': { totalXp: 0, level: 1, premiumTier: 'ultra', premiumExpiresAt: new Date('2027-01-01T00:00:00Z') },
    'app_config/global': { xpEventEnabled: true, xpEventMultiplier: 3, xpEventStartsAt: new Date('2026-01-01T00:00:00Z'), xpEventEndsAt: new Date('2027-01-01T00:00:00Z') },
  });
  await h.online(as('u1'), {});
  setNow(Date.parse('2026-12-09T12:01:00Z'));
  const r = await h.online(as('u1'), {});
  assert.equal(r.xp, 2); // 8x de ULTRA e 3x de evento NÃO se aplicam
  assert.equal(r.minutes, 1);
});

test('online: usuário sem documento não credita e não cria nada', async () => {
  const { fs, h } = setupXp();
  fs.docs.delete('users_xp/u1');
  const r = await h.online(as('u1'), {});
  assert.deepEqual(r, { ok: true, credited: false, reason: 'user_missing', xp: 0, minutes: 0, totalXp: 0, level: 1, totalSecondsOnline: 0 });
  assert.equal(fs.docs.has('users_xp/u1'), false);
  assert.equal([...fs.docs.keys()].some((k) => k.startsWith('xp_ledger/')), false);
});

test('online: reset diário zera os contadores de ontem antes de somar', async () => {
  const { fs, h, setNow } = setupXp({
    'users_xp/u1': { totalXp: 10, level: 1, lastMissionReset: '2026-12-08', dailyMissions: { articlesRead: 2, commentsPosted: 1, articlesShared: 1, minutesOnline: 5, rewardsCollected: ['articles'] } },
  });
  await h.online(as('u1'), {});
  const user = fs.docs.get('users_xp/u1');
  assert.equal(user.lastMissionReset, '2026-12-09');
  assert.deepEqual(user.dailyMissions, { articlesRead: 0, commentsPosted: 0, articlesShared: 0, minutesOnline: 0, rewardsCollected: [] });
  setNow(Date.parse('2026-12-09T12:01:00Z'));
  await h.online(as('u1'), {});
  assert.equal(fs.docs.get('users_xp/u1').dailyMissions.minutesOnline, 1); // os 5 de ontem não voltam
});

// ── Resgate de missão diária ───────────────────────────────────────────────

test('MISSION_DEFS: metas e recompensas iguais às do app', () => {
  assert.deepEqual(Object.keys(MISSION_DEFS), ['articles', 'comments', 'shares', 'minutes']);
  assert.deepEqual(Object.values(MISSION_DEFS).map((d) => [d.key, d.target, d.xp, d.rewardKey]), [
    ['articlesRead', 2, 25, 'articles'],
    ['commentsPosted', 1, 40, 'comments'],
    ['articlesShared', 1, 15, 'shares'],
    ['minutesOnline', 1, 20, 'time'], // 'time' é a chave do app — não 'minutes'
  ]);
});

test('claim: missão inválida → 400 invalid_mission', async () => {
  const { h } = setupXp();
  for (const bad of [undefined, null, '', 'todas', 'articlesRead', 'TIME', 42]) {
    await assert.rejects(() => h.claim(as('u1'), { mission: bad }), code('invalid_mission'));
  }
});

test('claim: não concluída → not_completed, sem XP e sem ledger', async () => {
  const { fs, h } = setupXp({
    'users_xp/u1': { totalXp: 10, level: 1, lastMissionReset: '2026-12-09', dailyMissions: { articlesRead: 1, commentsPosted: 0, articlesShared: 0, minutesOnline: 0, rewardsCollected: [] } },
  });
  assert.deepEqual(await h.claim(as('u1'), { mission: 'articles' }), { ok: true, credited: false, reason: 'not_completed' });
  assert.equal(fs.docs.get('users_xp/u1').totalXp, 10);
  assert.equal([...fs.docs.keys()].some((k) => k.startsWith('xp_ledger/')), false);
});

test('claim: recompensa exata por missão e totalXp/nível atualizados', async () => {
  const cases = [
    ['articles', { articlesRead: 2 }, 25, 'articles'],
    ['comments', { commentsPosted: 1 }, 40, 'comments'],
    ['shares', { articlesShared: 1 }, 15, 'shares'],
    ['minutes', { minutesOnline: 1 }, 20, 'time'],
  ];
  for (const [mission, counters, xp, rewardKey] of cases) {
    const { fs, h } = setupXp({
      'users_xp/u1': { totalXp: 30, level: 1, lastMissionReset: '2026-12-09', dailyMissions: { articlesRead: 0, commentsPosted: 0, articlesShared: 0, minutesOnline: 0, rewardsCollected: [], ...counters } },
    });
    const r = await h.claim(as('u1'), { mission });
    assert.deepEqual(r, { ok: true, credited: true, xp, mission, totalXp: 30 + xp, level: 2 }); // 30+15=45 já cruza o nível 2 (35 XP)
    const user = fs.docs.get('users_xp/u1');
    assert.equal(user.totalXp, 30 + xp);
    assert.equal(user.level, 2);
    assert.ok(user.dailyMissions.rewardsCollected.includes(rewardKey), mission);
    const ledgerId = await sha256Hex(`missionxp|u1|2026-12-09|${rewardKey}`);
    const ledger = fs.docs.get(`xp_ledger/${ledgerId}`);
    assert.equal(ledger.kind, 'mission');
    assert.equal(ledger.rewardKey, rewardKey);
    assert.equal(ledger.xp, xp);
  }
});

test('claim: duplo resgate paga uma vez; segunda chamada → already_claimed', async () => {
  const { fs, h } = setupXp({
    'users_xp/u1': { totalXp: 0, level: 1, lastMissionReset: '2026-12-09', dailyMissions: { articlesRead: 2, commentsPosted: 0, articlesShared: 0, minutesOnline: 0, rewardsCollected: [] } },
  });
  assert.deepEqual(await h.claim(as('u1'), { mission: 'articles' }), { ok: true, credited: true, xp: 25, mission: 'articles', totalXp: 25, level: 1 });
  assert.deepEqual(await h.claim(as('u1'), { mission: 'articles' }), { ok: true, credited: false, reason: 'already_claimed' });
  assert.equal(fs.docs.get('users_xp/u1').totalXp, 25);
  assert.deepEqual(fs.docs.get('users_xp/u1').dailyMissions.rewardsCollected, ['articles']);
});

test('claim: já resgatada no app (chave "time") bloqueia o resgate no portal', async () => {
  const { fs, h } = setupXp({
    'users_xp/u1': { totalXp: 20, level: 1, lastMissionReset: '2026-12-09', dailyMissions: { articlesRead: 0, commentsPosted: 0, articlesShared: 0, minutesOnline: 1, rewardsCollected: ['time'] } },
  });
  assert.deepEqual(await h.claim(as('u1'), { mission: 'minutes' }), { ok: true, credited: false, reason: 'already_claimed' });
  assert.equal(fs.docs.get('users_xp/u1').totalXp, 20);
});

test('claim: reset diário — contadores de ontem zeram e o resgate é negado', async () => {
  const { fs, h } = setupXp({
    'users_xp/u1': { totalXp: 10, level: 1, lastMissionReset: '2026-12-08', dailyMissions: { articlesRead: 2, commentsPosted: 1, articlesShared: 1, minutesOnline: 1, rewardsCollected: ['articles'] } },
  });
  assert.deepEqual(await h.claim(as('u1'), { mission: 'articles' }), { ok: true, credited: false, reason: 'not_completed' });
  const user = fs.docs.get('users_xp/u1');
  assert.equal(user.lastMissionReset, '2026-12-09'); // o reset persistiu mesmo negado
  assert.deepEqual(user.dailyMissions, { articlesRead: 0, commentsPosted: 0, articlesShared: 0, minutesOnline: 0, rewardsCollected: [] });
  assert.equal(user.totalXp, 10);
});

// ── Reset diário dentro do crédito (bug 1: missão "ler a matéria") ────────
// O reset DEPOIS da primeira leitura do dia apagava o contador: com
// lastMissionReset de ontem e articlesRead 2 (de ontem), a 1ª leitura de
// hoje tem que zerar e contar 1 — não somar 3 nem voltar a 0.

const staleMissions = {
  'users_xp/u1': {
    totalXp: 10, level: 1, lastMissionReset: '2026-12-08',
    dailyMissions: { articlesRead: 2, commentsPosted: 1, articlesShared: 1, minutesOnline: 1, rewardsCollected: ['articles'] },
  },
};

test('read: reset defasado — zera os contadores de ontem antes de somar a leitura de hoje', async () => {
  const { fs, h } = setupXp(staleMissions);
  const r = await h.read(as('u1'), { postId: 'p1' });
  assert.deepEqual(r, { ok: true, credited: true, xp: READ_XP });
  const user = fs.docs.get('users_xp/u1');
  assert.equal(user.dailyMissions.articlesRead, 1); // 2 de ontem zerados + 1 de hoje
  assert.equal(user.lastMissionReset, '2026-12-09');
  assert.equal(user.dailyMissions.commentsPosted, 0); // as outras também zeraram
  assert.equal(user.dailyMissions.articlesShared, 0);
  assert.deepEqual(user.dailyMissions.rewardsCollected, []);
  assert.equal(user.stats.articlesRead, 1); // stats (histórico) não é zerado
});

test('read: fluxo completo com reset defasado — 2 leituras hoje liberam o resgate (+25 XP)', async () => {
  const { fs, h } = setupXp({
    ...staleMissions,
    'noticias/p2': { status: 'publicado', titulo: 'Matéria 2' },
  });
  assert.deepEqual(await h.read(as('u1'), { postId: 'p1' }), { ok: true, credited: true, xp: READ_XP });
  assert.deepEqual(await h.read(as('u1'), { postId: 'p2' }), { ok: true, credited: true, xp: READ_XP });
  assert.equal(fs.docs.get('users_xp/u1').dailyMissions.articlesRead, 2);
  const claim = await h.claim(as('u1'), { mission: 'articles' });
  assert.deepEqual(claim, { ok: true, credited: true, xp: 25, mission: 'articles', totalXp: 45, level: 2 });
});

test('share: reset defasado — zera antes de somar e o resgate de shares funciona', async () => {
  const { fs, h } = setupXp(staleMissions);
  assert.deepEqual(await h.share(as('u1'), { postId: 'p1' }), { ok: true, credited: true, xp: SHARE_XP });
  const user = fs.docs.get('users_xp/u1');
  assert.equal(user.dailyMissions.articlesShared, 1);
  assert.equal(user.lastMissionReset, '2026-12-09');
  const claim = await h.claim(as('u1'), { mission: 'shares' });
  assert.deepEqual(claim, { ok: true, credited: true, xp: 15, mission: 'shares', totalXp: 40, level: 2 });
});

test('comment: reset defasado — zera antes de somar e o resgate de comentários funciona', async () => {
  const { fs, h } = setupXp(staleMissions);
  assert.deepEqual(await h.comment(as('u1'), { postId: 'p1', commentId: 'c1' }), { ok: true, credited: true, xp: COMMENT_XP });
  const user = fs.docs.get('users_xp/u1');
  assert.equal(user.dailyMissions.commentsPosted, 1);
  assert.equal(user.lastMissionReset, '2026-12-09');
  const claim = await h.claim(as('u1'), { mission: 'comments' });
  assert.deepEqual(claim, { ok: true, credited: true, xp: 40, mission: 'comments', totalXp: 70, level: 2 });
});

test('checkin: reset defasado — zera os contadores de ontem junto com o check-in', async () => {
  const { fs, h } = setupXp(staleMissions);
  assert.deepEqual(await h.checkin(as('u1'), { date: '2026-12-09' }), { ok: true, credited: true, xp: 10, baseXp: 10, bonusXp: 0, streak: 1, reward: null });
  const user = fs.docs.get('users_xp/u1');
  assert.equal(user.lastMissionReset, '2026-12-09');
  assert.deepEqual(user.dailyMissions, { articlesRead: 0, commentsPosted: 0, articlesShared: 0, minutesOnline: 0, rewardsCollected: [] });
});

test('claim: usuário sem documento → user_missing', async () => {
  const { fs, h } = setupXp();
  fs.docs.delete('users_xp/u1');
  assert.deepEqual(await h.claim(as('u1'), { mission: 'articles' }), { ok: true, credited: false, reason: 'user_missing' });
  assert.equal([...fs.docs.keys()].some((k) => k.startsWith('xp_ledger/')), false);
});
