// Reserva de ID de usuário: usernames/{id}.
// Rodar junto dos outros (ver package.json -> npm test).

const { test, before, after, beforeEach } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} = require('@firebase/rules-unit-testing');
const firebase = require('firebase/compat/app');

try {
  firebase.firestore.setLogLevel('silent');
} catch (_) {}

const ts = () => firebase.firestore.FieldValue.serverTimestamp();
let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-horizonte-usernames',
    firestore: {
      rules: fs.readFileSync(path.join(__dirname, '../../firestore.rules'), 'utf8'),
    },
  });
});
after(async () => env.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    await ctx.firestore().doc('admins/adminUid').set({ role: 'admin' });
  });
});

const userDb = (uid) => env.authenticatedContext(uid).firestore();
const anonDb = () => env.unauthenticatedContext().firestore();
const reservation = (uid) => ({ uid, createdAt: ts() });

test('sem login dá para CHECAR um ID (cadastro), mas não listar nem criar', async () => {
  await assertSucceeds(anonDb().doc('usernames/livre').get());
  await assertFails(anonDb().collection('usernames').get());
  await assertFails(anonDb().doc('usernames/livre').set(reservation('x')));
});

test('o usuário reserva um ID livre para si, e só para si', async () => {
  await assertSucceeds(userDb('userA').doc('usernames/maria').set(reservation('userA')));
  await assertFails(userDb('userB').doc('usernames/joao').set(reservation('userA')));
});

test('um ID já reservado não pode ser tomado nem sobrescrito por outro', async () => {
  await assertSucceeds(userDb('userA').doc('usernames/maria').set(reservation('userA')));
  await assertFails(userDb('userB').doc('usernames/maria').set(reservation('userB')));
  await assertFails(userDb('userA').doc('usernames/maria').set(reservation('userA')));
});

test('formato do ID e campos extras são validados', async () => {
  const a = userDb('userA');
  await assertFails(a.doc('usernames/MARIA').set(reservation('userA')));
  await assertFails(a.doc('usernames/ab').set(reservation('userA')));
  await assertFails(a.doc('usernames/com-hifen').set(reservation('userA')));
  await assertFails(a.doc('usernames/maria').set({ uid: 'userA', createdAt: ts(), extra: 1 }));
});

test('só o dono (ou admin) libera o ID; apagar um ID inexistente é inofensivo', async () => {
  await assertSucceeds(userDb('userA').doc('usernames/maria').set(reservation('userA')));
  await assertFails(userDb('userB').doc('usernames/maria').delete());
  await assertSucceeds(userDb('userA').doc('usernames/maria').delete());
  await assertSucceeds(userDb('userA').doc('usernames/nunca_existiu').delete());
  await assertSucceeds(userDb('userA').doc('usernames/outro').set(reservation('userA')));
  await assertSucceeds(userDb('adminUid').doc('usernames/outro').delete());
});

test('troca de ID: libera o antigo e reserva o novo no mesmo batch', async () => {
  const a = userDb('userA');
  await assertSucceeds(a.doc('usernames/antigo').set(reservation('userA')));
  const batch = a.batch();
  batch.delete(a.doc('usernames/antigo'));
  batch.set(a.doc('usernames/novo'), reservation('userA'));
  await assertSucceeds(batch.commit());
});