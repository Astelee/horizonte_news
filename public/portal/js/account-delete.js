// Exclusão completa da conta no portal — espelho EXATO do app
// (lib/screens/settings_screen.dart _handleDeleteAccount + helpers, e
// PrivateProfileService.deleteOwn).
//
// Por que um módulo separado: o guarda de segurança (tests/portal/
// security.test.mjs) proíbe deleteDoc/updateDoc em firebase.js, e a
// exclusão precisa apagar documentos de várias coleções. Este arquivo é
// o ÚNICO lugar do portal que apaga dados do usuário, e só os dele:
// cada apagamento mira o próprio uid (ou um documento que ele escreveu).
// Nada aqui grava XP, nível, conquistas ou plano — só apaga.
//
// ORDEM (a mesma do app, e pelo mesmo motivo): primeiro tudo que depende
// de o usuário ainda estar autenticado (comentários, visualizações,
// compartilhamentos, logs, identidade, check-ins), e só no fim os
// documentos de perfil; o Firebase Auth é o ÚLTIMO passo.
//
// ANTES de apagar qualquer coisa, confere se o login é recente (< 4 min):
// o Firebase Auth só deixa apagar a conta com login recente, e apagar os
// dados antes de descobrir isso deixaria a conta pela metade.
import * as F from './firebase.js';

const FRESH_LOGIN_MS = 4 * 60 * 1000;

function requiresRecentLogin() {
  const err = new Error('requires-recent-login');
  err.code = 'requires-recent-login';
  return err;
}

/** Roda [job] para cada item, [size] por vez, esperando cada grupo. */
async function forEachInParallel(items, size, job) {
  for (let i = 0; i < items.length; i += size) {
    const end = Math.min(items.length, i + size);
    await Promise.all(items.slice(i, end).map(job));
  }
}

/** Apaga todos os comentários e respostas escritos por [uid].
 *  Percorre comments/{postId}/postComments em vez de collectionGroup:
 *  uma consulta de grupo com filtro exigiria um índice criado à mão no
 *  console do Firebase. Limites das regras (usuário comum só apaga o que
 *  ele mesmo escreveu): comentário raiz do usuário → apaga só o documento
 *  dele (respostas de OUTRAS pessoas ficam órfãs, invisíveis no app);
 *  resposta do usuário em comentário de outra pessoa → apaga e decrementa
 *  o repliesCount do pai de 1 em 1, no MESMO batch (a regra só aceita -1
 *  junto da exclusão da resposta apontada por lastReplyId). */
async function deleteUserComments(db, fsM, uid) {
  const posts = await fsM.getDocs(fsM.collection(db, 'comments'));
  await forEachInParallel(posts.docs, 6, async (post) => {
    const roots = await fsM.getDocs(fsM.collection(post.ref, 'postComments'));
    await forEachInParallel(roots.docs, 10, async (root) => {
      const rootData = root.data();
      if (rootData.userId === uid) {
        try { await fsM.deleteDoc(root.ref); } catch { /* ignora */ }
        return;
      }
      const count = rootData.repliesCount;
      if (typeof count === 'number' && count <= 0) return;
      let mine;
      try {
        mine = await fsM.getDocs(fsM.query(fsM.collection(root.ref, 'replies'), fsM.where('userId', '==', uid)));
      } catch { return; }
      // Em sequência dentro do MESMO comentário pai: cada exclusão mexe
      // no repliesCount dele (-1 por vez, como as regras exigem).
      for (const r of mine.docs) {
        try {
          const batch = fsM.writeBatch(db);
          batch.delete(r.ref);
          batch.update(root.ref, { repliesCount: fsM.increment(-1), lastReplyId: r.id });
          await batch.commit();
        } catch {
          try { await fsM.deleteDoc(r.ref); } catch { /* ignora */ }
        }
      }
    });
  });
}

/** Apaga o documento do usuário em `{parentCol}/{postId}/{subCol}/{uid}`
 *  para TODOS os posts, em lotes de 400. Apagar um documento que não
 *  existe é permitido pelas regras (só exige ser o dono), então não
 *  precisa checar antes. [bestEffort]: engole erros (compartilhamentos,
 *  que nunca devem impedir a exclusão da conta). */
async function deleteUserMarks(db, fsM, parentCol, subCol, uid, bestEffort = false) {
  try {
    const snap = await fsM.getDocs(fsM.collection(db, parentCol));
    const refs = snap.docs.map((d) => fsM.doc(d.ref, subCol, uid));
    for (let i = 0; i < refs.length; i += 400) {
      const chunk = refs.slice(i, i + 400);
      try {
        const batch = fsM.writeBatch(db);
        for (const r of chunk) batch.delete(r);
        await batch.commit();
      } catch {
        // Se o lote inteiro for recusado, tenta um a um (em paralelo).
        await Promise.all(chunk.map(async (r) => { try { await fsM.deleteDoc(r); } catch { /* ignora */ } }));
      }
    }
  } catch (e) {
    if (!bestEffort) throw e;
  }
}

/** Logs de admin sobre o usuário (usuário comum não tem permissão de ler:
 *  ignorado). */
async function deleteAdminLogsAbout(db, fsM, uid) {
  try {
    const logs = await fsM.getDocs(fsM.query(fsM.collection(db, 'admin_logs'), fsM.where('targetUid', '==', uid)));
    if (logs.docs.length === 0) return;
    const batch = fsM.writeBatch(db);
    for (const log of logs.docs) batch.delete(log.ref);
    await batch.commit();
  } catch { /* ignora */ }
}

/** Banimento, presença e reserva do @ID. A leitura de users_xp (de onde
 *  sai o ID atual) precisa acontecer antes de o perfil ser apagado. */
async function deleteIdentityDocs(db, fsM, uid) {
  const jobs = [
    (async () => { try { await fsM.deleteDoc(fsM.doc(db, 'banned_users', uid)); } catch { /* ignora */ } })(),
    (async () => { try { await fsM.deleteDoc(fsM.doc(db, 'presence', uid)); } catch { /* ignora */ } })(),
    (async () => {
      try {
        const xp = await fsM.getDoc(fsM.doc(db, 'users_xp', uid));
        const name = xp.data()?.username;
        if (typeof name === 'string' && name) {
          await fsM.deleteDoc(fsM.doc(db, 'usernames', name.toLowerCase()));
        }
      } catch { /* ignora */ }
    })(),
  ];
  await Promise.all(jobs);
}

/** Apaga todos os documentos de uma subcoleção, em lotes de 400. */
async function deleteSubcollection(db, fsM, parentPath, subCol) {
  try {
    const snap = await fsM.getDocs(fsM.collection(db, ...parentPath.split('/'), subCol));
    if (snap.docs.length === 0) return;
    for (let i = 0; i < snap.docs.length; i += 400) {
      const batch = fsM.writeBatch(db);
      for (const d of snap.docs.slice(i, i + 400)) batch.delete(d.ref);
      await batch.commit();
    }
  } catch { /* ignora se a subcoleção não existir */ }
}

/** Exclui a conta do usuário logado e TODOS os dados dela, na ordem do
 *  app. Só aceita o uid do usuário autenticado; exige login recente
 *  (< 4 min) e lança 'requires-recent-login' caso contrário — ANTES de
 *  apagar qualquer coisa. */
export async function deleteOwnAccount(uid) {
  const { auth, authM, db, fsM } = await F.sdkHandles();
  const user = auth.currentUser;
  if (!user || user.uid !== uid) {
    const err = new Error('no-user');
    err.code = 'no-user';
    throw err;
  }

  // O Firebase Auth só deixa apagar a conta com login RECENTE: confere
  // ANTES de apagar qualquer coisa (ver o comentário no topo).
  const lastSignIn = user.metadata?.lastSignInTime ? Date.parse(user.metadata.lastSignInTime) : NaN;
  const loginIsFresh = Number.isFinite(lastSignIn) && Date.now() - lastSignIn < FRESH_LOGIN_MS;
  if (!loginIsFresh) throw requiresRecentLogin();

  // PASSOS 1 a 5 EM PARALELO (não dependem uns dos outros).
  await Promise.all([
    deleteUserComments(db, fsM, uid),
    deleteUserMarks(db, fsM, 'post_views', 'viewers', uid),
    deleteUserMarks(db, fsM, 'post_shares', 'sharers', uid, true),
    deleteAdminLogsAbout(db, fsM, uid),
    deleteIdentityDocs(db, fsM, uid),
    deleteSubcollection(db, fsM, `users_xp/${uid}`, 'checkins'),
  ]);

  // 6. Perfil e XP — por último, depois de tudo que dependia deles.
  try { await fsM.deleteDoc(fsM.doc(db, 'users_private', uid)); } catch { /* ignora */ }
  await fsM.deleteDoc(fsM.doc(db, 'users', uid));
  await fsM.deleteDoc(fsM.doc(db, 'users_xp', uid));

  // 7. Admin (só existe se o usuário era admin).
  try { await fsM.deleteDoc(fsM.doc(db, 'admins', uid)); } catch { /* ignora */ }

  // 8. Exclui o Firebase Auth.
  await authM.deleteUser(user);
}
