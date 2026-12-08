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