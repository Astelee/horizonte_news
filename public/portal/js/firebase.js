// Contas do portal — usa o MESMO projeto Firebase do app (Auth + Firestore). Nada é duplicado:
// o UID do Firebase Authentication é a identidade; perfil e progressão ficam em users_xp/{uid}.
// O SDK é carregado só quando alguma tela de conta é usada (as páginas de notícias não pagam esse custo).
import { CONFIG } from './config.js';
import * as M from './user-model.js';

let sdkPromise = null;
async function sdk() {
  if (!sdkPromise) {
    sdkPromise = (async () => {
      const { apiKey, projectId, authDomain, sdkVersion } = CONFIG.firebase;
      const base = `https://www.gstatic.com/firebasejs/${sdkVersion}`;
      const [appM, authM, fsM] = await Promise.all([
        import(`${base}/firebase-app.js`), import(`${base}/firebase-auth.js`), import(`${base}/firebase-firestore.js`)]);
      const app = appM.initializeApp({ apiKey, authDomain, projectId });
      return { authM, fsM, auth: authM.getAuth(app), db: fsM.getFirestore(app) };
    })().catch((e) => { sdkPromise = null; const err = new Error('sdk'); err.code = 'sdk-load'; err.cause = e; throw err; });
  }
  return sdkPromise;
}

const FLAG = 'hn:auth';
export const hasSessionHint = () => { try { return localStorage.getItem(FLAG) === '1'; } catch { return false; } };
const setHint = (on) => { try { on ? localStorage.setItem(FLAG, '1') : localStorage.removeItem(FLAG); } catch { /* ignora */ } };

// "Lembrar login" (login_screen.dart, auth_service.dart): só o e-mail fica
// salvo, para pré-preencher o campo no próximo login — a sessão em si é do
// Firebase Auth. Sair mantém o e-mail salvo (como AuthService.signOut);
// entrar sem marcar limpa (como AuthService.signIn com remember=false).
const REMEMBER_EMAIL_KEY = 'hn:remember-email';
export const getRememberedEmail = () => { try { return localStorage.getItem(REMEMBER_EMAIL_KEY) || ''; } catch { return ''; } };
const setRememberedEmail = (email) => { try { email ? localStorage.setItem(REMEMBER_EMAIL_KEY, email) : localStorage.removeItem(REMEMBER_EMAIL_KEY); } catch { /* ignora */ } };

// ── Sessão ──────────────────────────────────────────────────────────────────
// Estado vivo da sessão: UM listener persistente mantém `knownUser`
// atualizado a cada mudança (login/logout), então currentUser() nunca
// devolve o usuário de ANTES do logout. Antes, `firstState` resolvia uma
// única vez e currentUser() retornava `auth.currentUser || u` com o `u`
// obsoleto: depois de sair, o portal continuava achando que havia um
// usuário — /entrar rebotava para /completar-perfil, o cabeçalho mantinha
// o avatar "D" e não sobrava nenhuma entrada de login funcionando
// (2026-12-10: o Diego saiu e só via o registro). O drawer (drawer.js) já
// usava o listener persistente e estava certo; o cabeçalho e o roteador não.
let firstState = null; // promessa do primeiro estado conhecido
let knownUser; // undefined = estado inicial ainda desconhecido; null = deslogado
function ensureUserListener(auth, authM) {
  if (firstState) return;
  firstState = new Promise((resolve) => {
    authM.onAuthStateChanged(auth, (u) => { knownUser = u || null; resolve(u); });
  });
}
export async function currentUser() {
  const { auth, authM } = await sdk();
  ensureUserListener(auth, authM);
  await firstState;
  return auth.currentUser || knownUser || null;
}
export async function onUserChange(cb) {
  const { auth, authM } = await sdk();
  return authM.onAuthStateChanged(auth, (u) => { if (!u) setHint(false); cb(u); });
}

// ── ID de usuário ───────────────────────────────────────────────────────────
export async function usernameAvailable(username) {
  const { db, fsM, auth } = await sdk();
  const snap = await fsM.getDoc(fsM.doc(db, 'usernames', M.normalizeUsername(username)));
  if (!snap.exists()) return true;
  return !!auth.currentUser && snap.data()?.uid === auth.currentUser.uid;
}

// ── Perfil (users_xp / users_private) ───────────────────────────────────────
export async function getXpProfile(uid) {
  const { db, fsM } = await sdk();
  const snap = await fsM.getDoc(fsM.doc(db, 'users_xp', uid));
  return snap.exists() ? snap.data() : null;
}
/** Perfil completo: o documento existe E (tem ID de usuário OU já tem
 *  histórico real no app). O app NUNCA bloqueia uma conta sem ID — o
 *  perfil mostra "Definir ID de usuário" e tudo continua funcionando
 *  (profile_screen.dart) — e o cadastro do app é o único lugar que grava
 *  `username`: um doc criado por _initializeUser (xp_service.dart, sem
 *  `username`), pelo console ou antes do campo existir não tem ID, mas é
 *  uma conta existente com XP/nível/ranking. Antes o portal exigia só o
 *  ID e jogava essa conta no /completar-perfil como se fosse nova
 *  (2026-12-10: a conta ADM do Diego, nível 30, caiu no cadastro).
 *  Só um documento novo/vazio (sem ID e sem nenhum sinal de uso: 0 XP,
 *  nível 1, só 'first_login', estatísticas zeradas) ainda pede o cadastro.
 *  Conta estabelecida sem ID entra direto no perfil, como no app, e define
 *  o ID depois, na edição do perfil — nada é inventado nem sobrescrito. */
export const profileIsComplete = (d) => {
  if (!d || typeof d !== 'object') return false;
  if (typeof d.username === 'string' && d.username) return true;
  const n = (v) => Math.max(0, Number(v) || 0);
  const stats = d.stats || {};
  return n(d.totalXp) > 0 || n(d.level) > 1 || n(d.totalSecondsOnline) > 0
    || n(d.checkinStreak) > 0 || (Array.isArray(d.achievements) && d.achievements.length > 1)
    || n(stats.articlesRead) > 0 || n(stats.articlesShared) > 0 || n(stats.commentsPosted) > 0;
};

export async function watchXpProfile(uid, cb) {
  const { db, fsM } = await sdk();
  return fsM.onSnapshot(fsM.doc(db, 'users_xp', uid), (s) => cb(s.exists() ? s.data() : null), () => cb(null));
}

/** Equipa um pet (ou remove, com petId null). Espelha o setEquippedPet do app
 *  (lib/services/xp_service.dart): mesmo campo users_xp.equippedPetId, com
 *  set+merge (o app faz igual); a trava de nível é client-side (as rules
 *  não validam nível aqui). */
export async function setEquippedPet(uid, petId) {
  const { db, fsM } = await sdk();
  const ref = fsM.doc(db, 'users_xp', uid);
  if (petId == null) await fsM.setDoc(ref, { equippedPetId: fsM.deleteField() }, { merge: true });
  else await fsM.setDoc(ref, { equippedPetId: petId }, { merge: true });
}

/** Lê a solicitação de aprovação da foto de perfil em avatarApprovals/{uid}
 *  (leitura permitida ao dono — firestore.rules). Devolve o doc ou null. */
export async function getAvatarApproval(uid) {
  const { db, fsM } = await sdk();
  const snap = await fsM.getDoc(fsM.doc(db, 'avatarApprovals', uid));
  return snap.exists() ? snap.data() : null;
}

/** Equipa um avatar Premium (ou remove, com key null). Espelha o
 *  setEquippedPremiumAvatar do app (xp_service.dart): mesmo campo
 *  users_xp.equippedPremiumAvatarId, set+merge / deleteField; a trava de
 *  tier é client-side (as rules não validam tier aqui). */
export async function setEquippedPremiumAvatar(uid, key) {
  const { db, fsM } = await sdk();
  const ref = fsM.doc(db, 'users_xp', uid);
  if (key == null) await fsM.setDoc(ref, { equippedPremiumAvatarId: fsM.deleteField() }, { merge: true });
  else await fsM.setDoc(ref, { equippedPremiumAvatarId: key }, { merge: true });
}

/** Salva a personalização do nome (cor + efeitos + intensidade) em
 *  users_xp.nameStyle. Espelha o NameStyleService.save do app: set+merge
 *  com o mapa de styleToMap (name-style.js); a trava de assinatura é
 *  client-side (o seletor só abre para assinante ativo). */
export async function setNameStyle(uid, style) {
  const { db, fsM } = await sdk();
  await fsM.setDoc(fsM.doc(db, 'users_xp', uid), { nameStyle: style }, { merge: true });
}

/** Remove a personalização do nome (volta ao visual padrão). Espelha o
 *  reset do app, com set+merge e deleteField. */
export async function clearNameStyle(uid) {
  const { db, fsM } = await sdk();
  await fsM.setDoc(fsM.doc(db, 'users_xp', uid), { nameStyle: fsM.deleteField() }, { merge: true });
}

/** Edita o nome de exibição (Auth + users_xp). Espelha o
 *  profile_edit_sheets do app: updateDisplayName no Auth e set+merge em
 *  users_xp.displayName — campo liberado para o dono (firestore.rules). */
export async function updateDisplayName(uid, displayName) {
  const { auth, authM, db, fsM } = await sdk();
  const name = M.normalizeName(displayName);
  const user = auth.currentUser;
  if (user) await authM.updateProfile(user, { displayName: name });
  await fsM.setDoc(fsM.doc(db, 'users_xp', uid), { displayName: name }, { merge: true });
}

/** Troca o ID de usuário. Espelha o UsernameService do app: reserva o novo
 *  ID, libera o antigo e grava em users_xp.username — tudo no MESMO batch,
 *  para não ficar pela metade. Se o ID foi tomado, nada muda. */
export async function changeUsername(uid, newUsername, currentUsername) {
  const { db, fsM } = await sdk();
  const uname = M.normalizeUsername(newUsername);
  const current = M.normalizeUsername(currentUsername);
  if (!(await usernameAvailable(uname))) { const e = new Error('taken'); e.code = 'username-taken'; throw e; }
  const batch = fsM.writeBatch(db);
  batch.set(fsM.doc(db, 'usernames', uname), M.buildUsernameDoc(uid, fsM.serverTimestamp()));
  if (current && current !== uname) batch.delete(fsM.doc(db, 'usernames', current));
  batch.set(fsM.doc(db, 'users_xp', uid), { username: uname }, { merge: true });
  try {
    await batch.commit();
  } catch (e) {
    if (e?.code === 'permission-denied') { const err = new Error('username-taken'); err.code = 'username-taken'; throw err; }
    throw e;
  }
}

/** Lê a área privada do usuário (users_private): e-mail e data de
 *  nascimento (Timestamp). Devolve null se não existir. */
export async function getPrivateProfile(uid) {
  const { db, fsM } = await sdk();
  const snap = await fsM.getDoc(fsM.doc(db, 'users_private', uid));
  return snap.exists() ? snap.data() : null;
}

/** Liga/desliga "Mostrar minha idade". Espelha o PrivateProfileService do
 *  app: a data fica em users_private.birthDate; a cópia pública
 *  (users_xp.publicBirthDate) só existe enquanto a exibição está ativa —
 *  ao desligar, ela é removida. birthDateISO ("AAAA-MM-DD") é obrigatório
 *  para ligar quando ainda não há data salva. */
export async function setShowAge(uid, show, birthDateISO = null) {
  const { db, fsM } = await sdk();
  let birth = null;
  if (birthDateISO) {
    birth = M.parseBirthDate(birthDateISO);
    await fsM.setDoc(fsM.doc(db, 'users_private', uid),
      { birthDate: fsM.Timestamp.fromDate(birth), updatedAt: fsM.serverTimestamp() }, { merge: true });
  }
  const pub = { showAge: show };
  if (show && birth) pub.publicBirthDate = fsM.Timestamp.fromDate(birth);
  if (!show) pub.publicBirthDate = fsM.deleteField();
  await fsM.setDoc(fsM.doc(db, 'users_xp', uid), pub, { merge: true });
}

/** Acesso interno aos módulos do SDK (uso de account-delete.js, que precisa
 *  apagar documentos de várias coleções — o que o guarda de segurança
 *  proíbe neste arquivo). Não expõe nada além do que o próprio SDK já dá
 *  a qualquer módulo do portal. */
export const sdkHandles = () => sdk();

/** Cria (ou completa) o perfil. Reserva do ID + users_xp no MESMO batch: se o ID foi tomado, nada fica pela metade. */
export async function createProfile(user, { username, displayName, birthDate }) {
  const { db, fsM } = await sdk();
  const uname = M.normalizeUsername(username), name = M.normalizeName(displayName);
  const ts = fsM.serverTimestamp();
  const existing = await getXpProfile(user.uid);
  const batch = fsM.writeBatch(db);
  batch.set(fsM.doc(db, 'usernames', uname), M.buildUsernameDoc(user.uid, ts));
  if (existing) batch.update(fsM.doc(db, 'users_xp', user.uid), M.buildXpComplete({ username: uname, displayName: name, ts }));
  else batch.set(fsM.doc(db, 'users_xp', user.uid), M.buildXpCreate({ uid: user.uid, username: uname, displayName: name, ts }), { merge: true });
  try {
    await batch.commit();
  } catch (e) {
    if (e?.code === 'permission-denied') { const err = new Error('username-taken'); err.code = 'username-taken'; throw err; }
    throw e;
  }
  // E-mail e nascimento vão para a área PRIVADA (só o dono e admins leem), por último.
  const birth = M.parseBirthDate(birthDate);
  await fsM.setDoc(fsM.doc(db, 'users_private', user.uid),
    M.buildPrivateDoc({ email: user.email || '', birthTimestamp: fsM.Timestamp.fromDate(birth), ts }), { merge: true });
}

// ── Cadastro / login ────────────────────────────────────────────────────────
async function persist(remember) {
  const { auth, authM } = await sdk();
  await authM.setPersistence(auth, remember ? authM.browserLocalPersistence : authM.browserSessionPersistence);
}

/** Cadastro por e-mail/senha — espelha register_screen.dart: o app NÃO
 *  pede nome de exibição no cadastro (nem copia o ID para lá: o nome é
 *  escolhido depois, nas configurações). O portal também não pede mais:
 *  displayName nasce vazio e o perfil mostra o ID até o usuário definir
 *  um nome na edição do perfil. */
export async function registerWithEmail({ email, password, username, birthDate }) {
  const { auth, authM } = await sdk();
  if (!(await usernameAvailable(username))) { const e = new Error('taken'); e.code = 'username-taken'; throw e; }
  await persist(true);
  const cred = await authM.createUserWithEmailAndPassword(auth, M.normalizeEmail(email), password);
  const user = cred.user;
  try {
    await createProfile(user, { username, displayName: '', birthDate });
  } catch (e) {
    // Mesmo comportamento do app: se o perfil falhar, desfaz a conta para poder tentar de novo.
    try { await authM.deleteUser(user); } catch { /* ignora */ }
    throw e;
  }
  try { await authM.sendEmailVerification(user); } catch { /* o aviso na tela permite reenviar */ }
  setHint(true);
  return user;
}

let pendingLink = null; // credencial do Google aguardando o login com senha (contas já existentes)
export const hasPendingGoogleLink = () => !!pendingLink;
export const pendingLinkEmail = () => pendingLink?.email || '';

export async function loginWithEmail({ email, password, remember }) {
  const { auth, authM } = await sdk();
  await persist(remember);
  const cred = await authM.signInWithEmailAndPassword(auth, M.normalizeEmail(email), password);
  setRememberedEmail(remember ? M.normalizeEmail(email) : '');
  if (pendingLink) { // vincula o Google à conta existente (mesmo UID, sem duplicar)
    try { await authM.linkWithCredential(cred.user, pendingLink.credential); } catch { /* segue logado mesmo assim */ }
    pendingLink = null;
  }
  setHint(true);
  return cred.user;
}

// Login com Google por REDIRECIONAMENTO (2026-12-10). O popup
// (signInWithPopup) falha em todo lugar com auth/internal-error, sem abrir
// a janela do Google, mesmo com domínio autorizado, provedor ativado,
// origens JS do cliente OAuth conferidas e backend acessível (o login por
// e-mail funciona). O redirecionamento é o fluxo recomendado pelo Firebase
// para celular: não usa popup nenhum e, se falhar, o Google mostra a
// página real do erro em vez da mensagem genérica. A página sai daqui
// para o Google e volta para a mesma tela; o login se completa em
// completeGoogleRedirect(), chamado pelo roteador de conta.
export async function loginWithGoogle() {
  const { auth, authM } = await sdk();
  await persist(true);
  const provider = new authM.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  await authM.signInWithRedirect(auth, provider);
}

/** Completa o login com Google no retorno do redirecionamento: devolve
 *  { user, isNew } quando o redirecionamento acabou de concluir, null
 *  quando não houve redirecionamento. Se o Google devolveu um erro,
 *  rejeita com ele — e, no caso de conta existente com outra credencial,
 *  guarda a credencial em pendingLink, como o popup fazia, para o login
 *  por senha vincular o Google à mesma conta. */
export async function completeGoogleRedirect() {
  const { auth, authM } = await sdk();
  let res;
  try {
    res = await authM.getRedirectResult(auth);
  } catch (e) {
    if (e?.code === 'auth/account-exists-with-different-credential') {
      pendingLink = { credential: authM.GoogleAuthProvider.credentialFromError(e), email: e.customData?.email || '' };
    }
    throw e;
  }
  if (!res?.user) return null;
  setHint(true);
  return { user: res.user, isNew: !!authM.getAdditionalUserInfo(res)?.isNewUser };
}

export async function sendReset(email) {
  const { auth, authM } = await sdk();
  try { await authM.sendPasswordResetEmail(auth, M.normalizeEmail(email)); }
  catch (e) { if (e?.code !== 'auth/user-not-found') throw e; } // não revela se o e-mail existe
}

export async function resendVerification() {
  const { auth, authM } = await sdk();
  if (auth.currentUser) await authM.sendEmailVerification(auth.currentUser);
}

export async function logout() {
  const { auth, authM } = await sdk();
  await authM.signOut(auth);
  setHint(false);
}

/** Conta criada só com Google não tem senha — o app entra com e-mail+senha. Vincula uma senha à MESMA conta. */
export const hasPassword = (user) => !!user?.providerData?.some((p) => p.providerId === 'password');
export async function setAccountPassword(password) {
  const { auth, authM } = await sdk();
  const user = auth.currentUser;
  const credential = authM.EmailAuthProvider.credential(user.email, password);
  try {
    await authM.linkWithCredential(user, credential);
  } catch (e) {
    if (e?.code !== 'auth/requires-recent-login') throw e;
    await authM.reauthenticateWithPopup(user, new authM.GoogleAuthProvider());
    await authM.linkWithCredential(user, credential);
  }
}

// ── Ranking ─────────────────────────────────────────────────────────────────
export async function loadRanking() {
  const { db, fsM } = await sdk();
  const snap = await fsM.getDocs(fsM.query(fsM.collection(db, 'users_xp'), fsM.orderBy('totalXp', 'desc'), fsM.limit(30)));
  // Só o Top 10 (1º ao 10º). A margem de 30 cobre contas admin ocultas.
  return snap.docs.filter((d) => d.data().hiddenFromRanking !== true).slice(0, 10).map((d) => ({ uid: d.id, ...d.data() }));
}
export async function myRankPosition(totalXp) {
  const { db, fsM } = await sdk();
  const col = fsM.collection(db, 'users_xp');
  const above = (await fsM.getCountFromServer(fsM.query(col, fsM.where('totalXp', '>', totalXp)))).data().count;
  // Contas ocultas do ranking (admins) não contam, igual à lista do app. São poucas (1 leitura cada).
  const hidden = await fsM.getDocs(fsM.query(col, fsM.where('hiddenFromRanking', '==', true)));
  const hiddenAbove = hidden.docs.filter((d) => Number(d.data().totalXp) > totalXp).length;
  return Math.max(0, above - hiddenAbove) + 1;
}