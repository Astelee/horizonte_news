// Guarda de segurança: o portal NUNCA grava XP, nível, conquistas, foto, plano ou ranking.
// Toda gravação do portal precisa estar na lista abaixo (e passar pelas regras do firestore.rules).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../../public/portal/js/firebase.js', import.meta.url), 'utf8');
const ui = fs.readFileSync(new URL('../../public/portal/js/auth-ui.js', import.meta.url), 'utf8');

test('firebase.js só grava nas 3 coleções permitidas, com os modelos validados', () => {
  assert.equal(/updateDoc|deleteDoc|addDoc|runTransaction|increment\(/.test(src), false);
  const writes = [...src.matchAll(/(batch\.(?:set|update)|fsM\.setDoc)\(\s*fsM\.doc\(db,\s*'([a-z_]+)'/g)].map((m) => m[2]).sort();
  assert.deepEqual([...new Set(writes)], ['usernames', 'users_private', 'users_xp']);
  assert.match(src, /buildXpCreate/); assert.match(src, /buildXpComplete/); assert.match(src, /buildPrivateDoc/); assert.match(src, /buildUsernameDoc/);
});

test('nenhum trecho do portal escreve campos protegidos', () => {
  for (const f of ['totalXp', 'level:', 'achievements:', 'premiumTier', 'adminOverride', 'photoUrl:', 'hiddenFromRanking:']) {
    const lines = (src + ui).split('\n').filter((l) => l.includes(f) && /(set|update)Doc|batch\./.test(l));
    assert.deepEqual(lines, [], f);
  }
});

test('nenhuma chave privada ou segredo no código do navegador', () => {
  for (const f of ['config.js', 'firebase.js', 'auth-ui.js', 'api.js']) {
    const t = fs.readFileSync(new URL(`../../public/portal/js/${f}`, import.meta.url), 'utf8');
    assert.equal(/BEGIN (RSA )?PRIVATE KEY|private_key|client_secret|service[-_]account/i.test(t), false, f);
  }
});

// Guarda da exclusão de conta (Etapa 2): account-delete.js é o ÚNICO lugar
// do portal que apaga dados do usuário, e só os dele. Nada aqui grava:
// nenhum setDoc/addDoc/updateDoc; o único batch.update é o decremento de
// repliesCount (-1) junto da exclusão da resposta, como o app faz.
const del = fs.readFileSync(new URL('../../public/portal/js/account-delete.js', import.meta.url), 'utf8');

test('account-delete.js nunca grava XP, nível, conquistas ou plano', () => {
  assert.equal(/fsM\.(setDoc|addDoc|updateDoc)/.test(del), false);
  const updates = [...del.matchAll(/batch\.update\(/g)];
  assert.equal(updates.length, 1, 'só o decremento de repliesCount');
  assert.match(del, /batch\.update\(root\.ref, \{[^}]*repliesCount: fsM\.increment\(-1\)/);
  for (const f of ['totalXp', 'premiumTier', 'achievements', 'photoUrl', 'hiddenFromRanking', 'adminOverride', 'nameStyle', 'equippedPetId']) {
    assert.equal(del.includes(f), false, f);
  }
});

test('account-delete.js só apaga documentos do próprio usuário', () => {
  // Guarda: recusa qualquer uid que não seja o do usuário autenticado.
  assert.match(del, /user\.uid !== uid/);
  // Cada deleteDoc direto mira o próprio uid — ou a reserva do PRÓPRIO
  // @ID, lida do próprio users_xp antes de apagar o perfil.
  const direct = [...del.matchAll(/fsM\.deleteDoc\(fsM\.doc\(db, '([a-z_]+)', (.+?)\)\);/g)];
  assert.ok(direct.length >= 5, 'apagamentos diretos presentes');
  for (const [, col, id] of direct) {
    assert.ok(id === 'uid' || (col === 'usernames' && id === 'name.toLowerCase()'), `${col}/${id}`);
  }
  // Consultas sempre filtradas pelo próprio uid.
  assert.match(del, /where\('userId', '==', uid\)/);
  assert.match(del, /where\('targetUid', '==', uid\)/);
  // O Auth só é apagado no fim, e só o usuário autenticado.
  assert.match(del, /await authM\.deleteUser\(user\)/);
});

// Guarda dos comentários (Etapa 4): comments.js é o ÚNICO lugar do portal
// que escreve em comments/notifications/comment_reports, e só com as formas
// que as regras aceitam (batch atômico, transação de curtida, edição do
// próprio texto, moderação de admin). Nada aqui apaga perfil ou reserva.
const cm = fs.readFileSync(new URL('../../public/portal/js/comments.js', import.meta.url), 'utf8');

test('comments.js nunca escreve campos protegidos', () => {
  for (const f of ['totalXp', 'level:', 'achievements:', 'premiumTier', 'adminOverride', 'photoUrl:', 'hiddenFromRanking:']) {
    const lines = cm.split('\n').filter((l) => l.includes(f) && /(set|update)Doc|batch\./.test(l));
    assert.deepEqual(lines, [], f);
  }
});

test('comments.js só apaga comentários/respostas (nunca perfil, reserva ou XP)', () => {
  assert.equal(/deleteDoc\(fsM\.doc\(db, '(users_xp|usernames|users_private)'/.test(cm), false);
  assert.equal(/deleteUser/.test(cm), false);
  // O único setDoc em users_xp é a marca anti-spam; não há updateDoc lá.
  assert.equal(/updateDoc\(fsM\.doc\(db, 'users_xp'/.test(cm), false);
  const direct = [...cm.matchAll(/fsM\.deleteDoc\(([^;]+)\);/g)].map((m) => m[1]);
  assert.equal(direct.length, 1, 'só a exclusão do comentário-raiz');
  assert.match(direct[0], /rootRef\(fsM, db, postId, commentId\)/);
});

test('comments.js: curtida e resposta nunca mexem no contador sozinhas', () => {
  // likesCount só muda junto do doc de curtida (transação) e repliesCount
  // só junto da resposta (batch com lastReplyId) — igual ao app.
  assert.match(cm, /tx\.set\(like, \{ likerUid: user\.uid, createdAt: fsM\.serverTimestamp\(\) \}\)/);
  assert.match(cm, /tx\.update\(ref, \{ likesCount: fsM\.increment\(1\) \}\)/);
  assert.match(cm, /batch\.update\(rootRef\(fsM, db, postId, replyTo\.commentId\), \{\s+repliesCount: fsM\.increment\(1\),\s+lastReplyId: ref\.id,/);
});

test('account-delete.js exige login recente ANTES de apagar qualquer coisa', () => {
  const start = del.indexOf('export async function deleteOwnAccount');
  const body = del.slice(start, del.indexOf('await Promise.all', start));
  assert.match(body, /lastSignInTime/);
  assert.match(body, /requiresRecentLogin\(\)/);
  assert.match(body, /FRESH_LOGIN_MS/);
  assert.match(del, /err\.code = 'requires-recent-login'/);
});

// Guarda da foto de perfil (item 1): avatar.js é o ÚNICO lugar do portal
// que escreve em avatarApprovals, e só via sdkHandles (firebase.js continua
// sem updateDoc/deleteDoc/addDoc — ver o primeiro teste). A foto em si
// NUNCA é gravada pelo portal: o único photoUrl escrito é a REMOÇÃO
// (deleteField), que as regras permitem ao dono; a definição de photoUrl
// só acontece quando o admin aprova (avatarApprovals → users_xp).
const av = fs.readFileSync(new URL('../../public/portal/js/avatar.js', import.meta.url), 'utf8');

test('avatar.js só escreve em avatarApprovals (pendência) e users_xp (remoção da foto)', () => {
  const cols = [...av.matchAll(/fsM\.setDoc\(fsM\.doc\(db, '([A-Za-z_]+)'/g)].map((m) => m[1]).sort();
  assert.deepEqual([...new Set(cols)], ['avatarApprovals', 'users_xp']);
  assert.equal(/updateDoc|deleteDoc|addDoc|runTransaction/.test(av), false);
});

test('avatar.js nunca define photoUrl: só remove (deleteField), e a pendência é sempre pending', () => {
  const photoLines = av.split('\n').filter((l) => l.includes('photoUrl:') && /(set|update)Doc|batch\./.test(l));
  assert.ok(photoLines.length >= 1, 'a remoção da foto existe');
  for (const l of photoLines) assert.match(l, /deleteField\(\)/, l);
  assert.match(av, /status: 'pending'/);
  assert.match(av, /buildApprovalData\(/);
});