// Testes do modelo de usuário: validações e documentos contra as regras do firestore.rules.
// Rodar:  node --test tests/portal/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../../public/portal/js/user-model.js';
import * as L from '../../public/portal/js/levels.js';

const TS = { __ts: true }; // marcador de serverTimestamp()

test('ID de usuário: mesma regra do app (3-20, a-z 0-9 _)', () => {
  for (const ok of ['abc', 'joao_2026', 'a'.repeat(20), 'HorizonteNews'.slice(0, 5)]) assert.equal(M.validateUsername(ok), '', ok);
  for (const bad of ['', 'ab', 'a'.repeat(21), 'joão', 'a b', 'a-b', 'a.b']) assert.notEqual(M.validateUsername(bad), '', bad);
  assert.equal(M.normalizeUsername('  JoAo_1 '), 'joao_1');
  for (const n of ['abc', 'a_b_c']) assert.match(n, M.USERNAME_RE);
});

test('idade mínima de 16 anos (limites exatos)', () => {
  const today = new Date(2026, 11, 7); // 07/12/2026
  assert.equal(M.validateBirthDate('2010-12-07', today), '');            // faz 16 hoje
  assert.match(M.validateBirthDate('2010-12-08', today), /16 anos/);      // faz 16 amanhã
  assert.equal(M.validateBirthDate('2000-02-29', today), '');
  assert.match(M.validateBirthDate('2035-01-01', today), /inválida/);
  assert.match(M.validateBirthDate('1890-01-01', today), /inválida/);
  assert.match(M.validateBirthDate('2000-02-30', today), /nascimento/);  // dia inexistente
  assert.match(M.validateBirthDate('', today), /nascimento/);
  assert.equal(M.parseBirthDate('2000-05-17').toISOString(), '2000-05-17T12:00:00.000Z');
});

test('e-mail, senha, nome, confirmação e termos', () => {
  assert.equal(M.validateEmail('a@b.co'), ''); assert.notEqual(M.validateEmail('a@b'), ''); assert.notEqual(M.validateEmail('a b@c.com'), '');
  assert.equal(M.validatePassword('123456'), ''); assert.notEqual(M.validatePassword('12345'), '');
  assert.equal(M.validateDisplayName('Maria Silva'), ''); assert.notEqual(M.validateDisplayName('M'), ''); assert.notEqual(M.validateDisplayName('<b>x</b>'), '');
  assert.equal(M.validateConfirm('abc123', 'abc123'), ''); assert.notEqual(M.validateConfirm('abc123', 'abc124'), '');
  assert.notEqual(M.validateTerms(false), ''); assert.equal(M.validateTerms(true), '');
  assert.match(M.suggestUsername('João.Silva+x@gmail.com', 'João'), /^[a-z0-9_]{3,20}$/);
  assert.match(M.suggestUsername('a@x.com', ''), /^[a-z0-9_]{3,20}$/);
});

// ── Regras do Firestore reimplementadas só para conferir os documentos ──
const FORBIDDEN_XP_CREATE = ['photoUrl', 'premiumTier', 'premiumExpiresAt', 'premiumTrial', 'premiumSource', 'premiumPurchaseHash',
  'adminOverrideActive', 'adminOverrideLevel', 'adminOverrideTitleActive', 'adminOverrideTitleLevel', 'adminBackupTotalXp', 'email', 'birthDate'];
function xpCreateAllowed(d) { // firestore.rules → match /users_xp/{userId} allow create
  return FORBIDDEN_XP_CREATE.every((k) => !(k in d))
    && (!('totalXp' in d) || d.totalXp === 0) && (!('level' in d) || d.level === 1)
    && (!('totalSecondsOnline' in d) || d.totalSecondsOnline === 0)
    && (!('achievements' in d) || d.achievements.every((a) => a === 'first_login'));
}
const usernameCreateAllowed = (id, d, uid) => /^[a-z0-9_]{3,20}$/.test(id)
  && Object.keys(d).every((k) => ['uid', 'createdAt'].includes(k)) && d.uid === uid;
const privateAllowed = (d, tokenEmail) => Object.keys(d).every((k) => ['email', 'birthDate', 'updatedAt'].includes(k))
  && (!('email' in d) || d.email === tokenEmail);

test('documentos do cadastro passam nas regras do Firestore (e não dão XP/vantagem)', () => {
  const xp = M.buildXpCreate({ uid: 'U1', username: 'joao', displayName: 'João', ts: TS });
  assert.ok(xpCreateAllowed(xp));
  assert.equal(xp.totalXp, 0); assert.equal(xp.level, 1); assert.deepEqual(xp.achievements, ['first_login']);
  assert.equal(xp.uid, 'U1');
  assert.ok(usernameCreateAllowed('joao', M.buildUsernameDoc('U1', TS), 'U1'));
  assert.ok(!usernameCreateAllowed('joao', M.buildUsernameDoc('U1', TS), 'OUTRO')); // não reserva em nome de outro
  assert.ok(privateAllowed(M.buildPrivateDoc({ email: 'a@b.co', birthTimestamp: TS, ts: TS }), 'a@b.co'));
  assert.ok(!privateAllowed(M.buildPrivateDoc({ email: 'a@b.co', birthTimestamp: TS, ts: TS }), 'outro@b.co'));
  // nenhum campo protegido vaza para o documento público
  for (const k of FORBIDDEN_XP_CREATE) assert.ok(!(k in xp), k);
  const done = M.buildXpComplete({ username: 'joao', displayName: 'João', ts: TS });
  assert.deepEqual(Object.keys(done).sort(), ['acceptedTermsAt', 'displayName', 'username']); // nunca toca em XP/nível
});

test('mensagens de erro em português e erros silenciosos', () => {
  assert.match(M.errorMessage({ code: 'auth/email-already-in-use' }), /já está cadastrado/);
  assert.equal(M.errorMessage({ code: 'auth/wrong-password' }), M.errorMessage({ code: 'auth/user-not-found' })); // não revela se o e-mail existe
  assert.ok(M.isSilentError({ code: 'auth/popup-closed-by-user' }));
  assert.match(M.errorMessage({ code: 'algo/desconhecido' }), /Tente novamente/);
});

test('níveis: curva de XP, títulos e raridades idênticas ao app', () => {
  assert.equal(L.xpRequiredForLevel(2), 35); assert.equal(L.xpRequiredForLevel(5), 689); assert.equal(L.xpRequiredForLevel(30), 48778);
  assert.equal(L.levelFromXp(0), 1); assert.equal(L.levelFromXp(34), 1); assert.equal(L.levelFromXp(35), 2); assert.equal(L.levelFromXp(10 ** 7), 30);
  assert.equal(L.levelTitle(1), 'Visitante'); assert.equal(L.levelTitle(30), 'Horizonte Supremo');
  const exp = [[1, 'Comum'], [3, 'Comum'], [4, 'Incomum'], [7, 'Raro'], [10, 'Especial'], [13, 'Épico'], [16, 'Heroico'], [19, 'Lendário'], [22, 'Mítico'], [25, 'Supremo'], [28, 'Horizonte Elite'], [30, 'Horizonte Elite']];
  for (const [lv, name] of exp) assert.equal(L.rarityLabel(lv), name, `nível ${lv}`);
  assert.equal(L.AURA_SPECS.length, 30);
  assert.equal(L.buildProgress({ totalXp: 5, adminOverrideActive: true, adminOverrideLevel: 12 }).level, 12);
  assert.equal(L.buildProgress({ totalXp: 5, adminOverrideActive: false, adminOverrideLevel: 12 }).level, 1);
  const p = L.buildProgress({ totalXp: 10 ** 7 }); assert.ok(p.maxed && p.progress === 1);
});