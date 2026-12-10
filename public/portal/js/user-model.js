// Regras de cadastro e documentos do usuário — SEM dependência do Firebase (testável em Node).
// Espelha exatamente o cadastro do app (lib/screens/register_screen.dart, username_service.dart,
// private_profile_service.dart) e as regras de firestore.rules.

export const USERNAME_RE = /^[a-z0-9_]{3,20}$/;
export const MIN_AGE = 16;       // idade mínima do app
export const MIN_PASSWORD = 6;   // mínimo do app (e do Firebase)

export const normalizeUsername = (v) => String(v || '').trim().toLowerCase();
export const normalizeEmail = (v) => String(v || '').trim();
export const normalizeName = (v) => String(v || '').replace(/\s+/g, ' ').trim();

// ── Validações (retornam texto de erro em português, ou '' se estiver ok) ───
// Textos iguais aos do app (login_screen.dart, register_screen.dart,
// forgot_password_screen.dart): as telas do portal espelham as do app.
// Duas divergências DELIBERADAS, por segurança (não revelam se um e-mail
// existe): erro de login único para user-not-found/wrong-password/
// invalid-credential, e o reset de senha sempre mostra o mesmo sucesso.
export function validateUsername(v) {
  const u = normalizeUsername(v);
  if (!u) return 'Crie seu ID';
  if (u.length < 3) return 'Mínimo 3 caracteres';
  if (u.length > 20) return 'Máximo 20 caracteres';
  if (!USERNAME_RE.test(u)) return 'Apenas letras, números e _';
  return '';
}
export function validateDisplayName(v) {
  const n = normalizeName(v);
  if (n.length < 2) return 'Informe seu nome (mínimo 2 letras).';
  if (n.length > 40) return 'Máximo de 40 caracteres.';
  if (/[\u0000-\u001f<>]/.test(n)) return 'O nome contém caracteres inválidos.';
  return '';
}
export function validateEmail(v) {
  const e = normalizeEmail(v);
  if (!e) return 'Informe seu e-mail';
  if (e.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) return 'E-mail inválido';
  return '';
}
export function validatePassword(v) {
  if (!v) return 'Informe uma senha';
  if (v.length < MIN_PASSWORD) return `Mínimo ${MIN_PASSWORD} caracteres`;
  if (v.length > 128) return 'Senha muito longa.';
  return '';
}
export const validateConfirm = (pw, confirm) => (confirm && pw === confirm ? '' : 'As senhas não coincidem');

/** Idade completa em anos em `today` (data local). */
export function ageOn(birth, today = new Date()) {
  let age = today.getFullYear() - birth.getFullYear();
  const m = today.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age--;
  return age;
}
/** Converte "AAAA-MM-DD" (input date) em Date ao meio-dia UTC (evita virar o dia por fuso). */
export function parseBirthDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 12));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? d : null;
}
export function validateBirthDate(s, today = new Date()) {
  const d = parseBirthDate(s);
  if (!d) return 'Informe sua data de nascimento.';
  const local = new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const age = ageOn(local, today);
  if (age < 0 || age > 120) return 'Data de nascimento inválida.';
  if (age < MIN_AGE) return `Você precisa ter pelo menos ${MIN_AGE} anos para se cadastrar`;
  return '';
}
// Texto do app ("Você precisa aceitar os Termos de Serviço..."), com o nome
// do documento do portal ("Termos de Uso", pages.js) — a página /termos é
// a mesma nos dois, só o rótulo difere.
export const validateTerms = (ok) => (ok ? '' : 'Você precisa aceitar os Termos de Uso e a Política de Privacidade.');

/** Sugestão de ID a partir do e-mail/nome (cadastro com Google). */
export function suggestUsername(email, name) {
  const base = (String(email || '').split('@')[0] || String(name || '') || 'leitor')
    .toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '');
  const padded = base.length >= 3 ? base : (base + '_news').slice(0, 20);
  return padded.slice(0, 20);
}

// ── Documentos gravados (os valores `ts`/`toTimestamp` vêm do SDK) ──────────
/** usernames/{id} — reserva única do ID. */
export const buildUsernameDoc = (uid, ts) => ({ uid, createdAt: ts });

/** users_xp/{uid} — mesmo conteúdo que o app grava ao cadastrar (+ displayName, que o app também usa). */
export function buildXpCreate({ uid, username, displayName, ts }) {
  return {
    uid,
    username,
    displayName,
    acceptedTermsAt: ts,
    totalXp: 0,
    level: 1,
    totalSecondsOnline: 0,
    createdAt: ts,
    lastActivity: ts,
    achievements: ['first_login'],
    stats: { articlesRead: 0, articlesShared: 0, commentsPosted: 0 },
  };
}
/** Perfil já existente sem ID (conta criada antes do ID): só completa o que falta, nunca mexe em XP. */
export const buildXpComplete = ({ username, displayName, ts }) => ({ username, displayName, acceptedTermsAt: ts });

/** users_private/{uid} — e-mail e nascimento (área privada). */
export const buildPrivateDoc = ({ email, birthTimestamp, ts }) => ({ email, birthDate: birthTimestamp, updatedAt: ts });

// ── Mensagens de erro (códigos do Firebase → português) ─────────────────────
// Textos do app (login_screen.dart, register_screen.dart,
// forgot_password_screen.dart), com uma exceção deliberada: user-not-found,
// wrong-password e invalid-credential usam a MESMA mensagem do app para
// invalid-credential — o portal não revela se o e-mail existe (o teste
// user-model.test.mjs trava essa igualdade). O reset de senha segue a
// mesma regra (firebase.js: sendReset engole user-not-found).
const MESSAGES = {
  'auth/email-already-in-use': 'Este e-mail já está cadastrado.',
  'auth/weak-password': 'Senha muito fraca. Use pelo menos 6 caracteres.',
  'auth/invalid-email': 'Formato de e-mail inválido.',
  'auth/user-not-found': 'E-mail ou senha incorretos. Verifique e tente novamente.',
  'auth/wrong-password': 'E-mail ou senha incorretos. Verifique e tente novamente.',
  'auth/invalid-credential': 'E-mail ou senha incorretos. Verifique e tente novamente.',
  'auth/invalid-login-credentials': 'E-mail ou senha incorretos. Verifique e tente novamente.',
  'auth/too-many-requests': 'Muitas tentativas. Aguarde e tente novamente.',
  'auth/network-request-failed': 'Sem conexão com a internet.',
  'auth/user-disabled': 'Esta conta foi desativada.',
  'auth/operation-not-allowed': 'Este método de entrada ainda não está ativado.',
  'auth/unauthorized-domain': 'Este endereço do site ainda não está autorizado no Firebase.',
  'auth/popup-blocked': 'O navegador bloqueou a janela do Google. Permita pop-ups e tente de novo.',
  'auth/account-exists-with-different-credential': 'Já existe uma conta com este e-mail. Entre com sua senha para vincular o Google.',
  'auth/credential-already-in-use': 'Esta credencial já está vinculada a outra conta.',
  'auth/provider-already-linked': 'Este método já está vinculado à sua conta.',
  'auth/requires-recent-login': 'Por segurança, entre novamente e repita a operação.',
  'auth/missing-email': 'Informe seu e-mail.',
  'permission-denied': 'Operação não permitida.',
  'unavailable': 'Serviço indisponível no momento. Tente novamente.',
  'sdk-load': 'Não foi possível carregar o sistema de contas. Verifique a internet.',
  'username-taken': 'Este ID já está em uso. Escolha outro.',
};
const SILENT = new Set(['auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/user-cancelled']);

export const isSilentError = (e) => SILENT.has(e?.code);
export function errorMessage(e) {
  const code = e?.code || '';
  return MESSAGES[code] || 'Não foi possível concluir. Tente novamente.';
}