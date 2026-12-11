// Login/cadastro iguais aos do app + conta existente do app não cai no
// /completar-perfil + logout não some com o "Entrar" (2026-12-10).
// Rodar:  node --test tests/portal/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as M from '../../public/portal/js/user-model.js';
import * as F from '../../public/portal/js/firebase.js';

const authUi = fs.readFileSync(new URL('../../public/portal/js/auth-ui.js', import.meta.url), 'utf8');
const firebase = fs.readFileSync(new URL('../../public/portal/js/firebase.js', import.meta.url), 'utf8');
const config = fs.readFileSync(new URL('../../public/portal/js/config.js', import.meta.url), 'utf8');
const portalCss = fs.readFileSync(new URL('../../public/portal/css/portal.css', import.meta.url), 'utf8');
const sliceFn = (src, from, to) => src.slice(src.indexOf(from), to ? src.indexOf(to, src.indexOf(from)) : undefined);

// ── Gate: conta existente do app entra direto, sem novo cadastro ──────────
test('profileIsComplete: conta do app com XP/nível é completa mesmo sem ID', () => {
  // O caso do Diego: conta ADM nível 30, 52.691 XP, sem `username` no doc.
  assert.equal(F.profileIsComplete({ totalXp: 52691, level: 30, displayName: 'Diego' }), true);
  assert.equal(F.profileIsComplete({ username: 'horizontenews', totalXp: 52691 }), true);
  assert.equal(F.profileIsComplete({ level: 5, totalXp: 0 }), true);
  assert.equal(F.profileIsComplete({ totalSecondsOnline: 3600 }), true);
  assert.equal(F.profileIsComplete({ checkinStreak: 3 }), true);
  assert.equal(F.profileIsComplete({ stats: { articlesRead: 1, articlesShared: 0, commentsPosted: 0 } }), true);
  assert.equal(F.profileIsComplete({ achievements: ['first_login', 'leitor_10'] }), true);
});

test('profileIsComplete: documento novo/vazio ainda pede o cadastro', () => {
  assert.equal(F.profileIsComplete(null), false);
  assert.equal(F.profileIsComplete({}), false);
  assert.equal(F.profileIsComplete({ username: '' }), false);
  // Doc recém-criado (_initializeUser / buildXpCreate): 0 XP, nível 1,
  // só 'first_login', estatísticas zeradas.
  assert.equal(F.profileIsComplete({
    totalXp: 0, level: 1, totalSecondsOnline: 0,
    achievements: ['first_login'],
    stats: { articlesRead: 0, articlesShared: 0, commentsPosted: 0 },
  }), false);
});

// ── currentUser: nunca devolve o usuário de antes do logout ───────────────
test('currentUser: listener persistente, sem cache obsoleto de logout', () => {
  // O bug: firstState resolvia uma vez e currentUser() retornava
  // `auth.currentUser || u` com o `u` de antes do logout — /entrar rebotava
  // para /completar-perfil e o cabeçalho mantinha o avatar "D".
  assert.match(firebase, /knownUser = u \|\| null/);
  assert.match(firebase, /return auth\.currentUser \|\| knownUser \|\| null/);
  assert.equal(/const off = authM\.onAuthStateChanged\(auth, \(u\) => \{ off\(\); resolve\(u\); \}\)/.test(firebase), false);
  assert.match(firebase, /export async function currentUser\(\) \{/);
});

// ── "Lembrar login" (app: só o e-mail fica salvo, para pré-preencher) ────
test('e-mail lembrado: getter exportado e usado no login', () => {
  assert.match(firebase, /export const getRememberedEmail/);
  assert.match(firebase, /setRememberedEmail\(remember \? M\.normalizeEmail\(email\) : ''\)/);
  assert.equal(F.getRememberedEmail(), ''); // sem localStorage no Node
  assert.match(authUi, /const remembered = F\.getRememberedEmail\(\)/);
});

// ── Mensagens de validação iguais às do app ───────────────────────────────
test('validações: textos exatos do app (login/cadastro)', () => {
  assert.equal(M.validateUsername(''), 'Crie seu ID');
  assert.equal(M.validateUsername('ab'), 'Mínimo 3 caracteres');
  assert.equal(M.validateUsername('a'.repeat(21)), 'Máximo 20 caracteres');
  assert.equal(M.validateUsername('joão'), 'Apenas letras, números e _');
  assert.equal(M.validateEmail(''), 'Informe seu e-mail');
  assert.equal(M.validateEmail('a@b'), 'E-mail inválido');
  assert.equal(M.validatePassword(''), 'Informe uma senha');
  assert.equal(M.validatePassword('12345'), 'Mínimo 6 caracteres');
  assert.equal(M.validateConfirm('abc123', 'abc124'), 'As senhas não coincidem');
  assert.equal(M.validateTerms(false), 'Você precisa aceitar os Termos de Uso e a Política de Privacidade.');
  assert.match(M.validateBirthDate('2020-01-01', new Date(2026, 11, 10)), /pelo menos 16 anos para se cadastrar$/);
});

test('erros de login: mensagem única (não revela se o e-mail existe)', () => {
  const msg = 'E-mail ou senha incorretos. Verifique e tente novamente.';
  assert.equal(M.errorMessage({ code: 'auth/user-not-found' }), msg);
  assert.equal(M.errorMessage({ code: 'auth/wrong-password' }), msg);
  assert.equal(M.errorMessage({ code: 'auth/invalid-credential' }), msg);
  assert.equal(M.errorMessage({ code: 'auth/email-already-in-use' }), 'Este e-mail já está cadastrado.');
  assert.equal(M.errorMessage({ code: 'auth/network-request-failed' }), 'Sem conexão com a internet.');
});

// ── /entrar espelha login_screen.dart (+ Google, só do portal) ───────────
test('/entrar: campos, rótulos e fluxos iguais aos do app', () => {
  const login = sliceFn(authUi, 'function viewLogin(', 'function viewRegister(');
  assert.match(login, /shell\('LOGIN', 'Entre com seus dados'/);
  assert.match(login, /label: 'E-MAIL'/);
  assert.match(login, /placeholder="seu@email\.com"/);
  assert.match(login, /label: 'SENHA'/);
  assert.match(login, /placeholder="••••••••"/);
  assert.match(login, /Lembrar login/);
  assert.equal(login.includes('Manter conectado'), false);
  assert.match(login, /Esqueceu a senha\?/);
  assert.match(login, />ENTRAR</);
  assert.match(login, /Não tem uma conta\? <a href="\/cadastro" data-link>Cadastre-se<\/a>/);
  assert.match(login, /googleButton\('Entrar com Google'\)/);
  assert.match(login, /M\.validatePassword\(password\)/);
});

// ── /cadastro espelha register_screen.dart (+ Google, só do portal) ──────
test('/cadastro: ordem ID → e-mail → nascimento → senha → confirmar → termos', () => {
  const reg = sliceFn(authUi, 'function viewRegister(', 'function viewComplete(');
  assert.match(reg, /shell\('CRIAR CONTA', 'Cadastre-se para interagir e salvar notícias'/);
  // O campo do ID vive no usernameField() e o de nascimento no
  // birthDateField() (reusados pelo /completar-perfil).
  const idField = sliceFn(authUi, 'function usernameField(', 'function birthDateField(');
  assert.match(idField, /SEU ID DE USUÁRIO/);
  assert.match(idField, /Será usado para te identificar nos comentários e no ranking/);
  assert.match(idField, /prefix: '@'/);
  const birthField = sliceFn(authUi, 'function birthDateField(', 'function profileFields(');
  assert.match(birthField, /label: 'DATA DE NASCIMENTO'/);
  assert.match(reg, /label: 'E-MAIL'/);
  assert.match(reg, /label: 'SENHA'/);
  assert.match(reg, /label: 'CONFIRMAR SENHA'/);
  assert.match(reg, /As senhas coincidem/);
  // O checkbox dos termos vive no termsField() (reusado pelo /completar-perfil).
  const terms = sliceFn(authUi, 'function termsField(', 'function bindUsernameCheck(');
  assert.match(terms, /Concordo com os /);
  assert.match(reg, />CRIAR CONTA</);
  assert.match(reg, /Já tem uma conta\? <a href="\/entrar" data-link>Entrar<\/a>/);
  assert.match(reg, /googleButton\('Continuar com Google'\)/);
  // Sem nome de exibição no cadastro (o app não pede; o nome é definido depois).
  assert.equal(reg.includes('displayName'), false);
  assert.equal(reg.includes('Nome de exibição'), false);
  const order = ['usernameField()', "id: 'email'", 'birthDateField()', "id: 'password'", "id: 'confirm'"]
    .map((s) => reg.indexOf(s));
  for (let i = 0; i < order.length; i++) assert.ok(order[i] >= 0, `falta ${i}`);
  for (let i = 1; i < order.length; i++) assert.ok(order[i] > order[i - 1], 'ordem dos campos');
  // Só envia com ID confirmado disponível, como o app.
  assert.match(reg, /ensureUsernameAvailable\(form, v\.username\)/);
  assert.match(reg, /registerWithEmail\(\{ email: form\.email\.value, password: form\.password\.value, username: v\.username, birthDate: v\.birthDate \}\)/);
});

// ── /completar-perfil mostra a conta conectada ────────────────────────────
test('/completar-perfil: mostra o e-mail conectado e o aviso de conta errada', () => {
  const complete = sliceFn(authUi, 'function viewComplete(', 'function viewReset(');
  assert.match(complete, /Conta conectada:/);
  assert.match(complete, /user\.email/);
  assert.match(complete, /sem o seu nível e XP/);
  assert.match(complete, /Sair e usar outra conta/);
  assert.match(complete, /ensureUsernameAvailable\(form, v\.username\)/);
});

// ── /recuperar-senha espelha forgot_password_screen.dart ──────────────────
test('/recuperar-senha: título, campo, botão e estado de sucesso do app', () => {
  const reset = sliceFn(authUi, 'function viewReset(', '// ── Resgate de missão');
  assert.match(reset, /shell\('Esqueceu sua senha\?', 'Informe seu e-mail e enviaremos um link para redefinição\.'/);
  assert.match(reset, /label: 'SEU E-MAIL'/);
  assert.match(reset, /placeholder="voce@email\.com"/);
  assert.match(reset, /Receber link de recuperação/);
  assert.match(reset, /shell\('Link enviado!'/);
  assert.match(reset, /Verifique também sua caixa de spam/);
  assert.match(reset, /Voltar ao login/);
});

// ── Perfil: conta sem ID mostra "Definir ID de usuário" (como no app) ────
test('perfil: sem ID, mostra "Definir ID de usuário" em vez de "@" vazio', () => {
  assert.match(authUi, /data-set-username>Definir ID de usuário<\/button>/);
  assert.match(authUi, /document\.getElementById\('acc-edit-username'\)\?\.click\(\)/);
});

// ── CSS de apoio ───────────────────────────────────────────────────────────
test('css: prefixo @ do ID, caixa da conta conectada e botão de definir ID', () => {
  assert.match(portalCss, /\.field__prefix\{/);
  assert.match(portalCss, /\.field \.field__row--prefixed input\[type=text\]\{/);
  assert.match(portalCss, /\.auth__account\{/);
  assert.match(portalCss, /\.profile__set-username\{/);
});

// ── Login com Google: a falha mostra o código exato do Firebase ──────────
test('googleFlow: erro do Google mostra o código do Firebase na tela', () => {
  // O botão "Entrar com Google" falha em todo lugar (navegador de teste e
  // celular do Diego) com a mensagem genérica, sem abrir o popup — e o
  // código exato nunca aparecia na tela (2026-12-10). Até a causa real ser
  // corrigida, o código vai junto da mensagem, só no fluxo Google.
  const flow = sliceFn(authUi, 'async function googleFlow(', '// ── Entrar');
  assert.ok(flow.includes("showMsg('err', M.errorMessage(e) + (e?.code ? ` (${e.code})` : ''))"));
  // errorMessage() não muda: os textos do app continuam travados.
  assert.equal(M.errorMessage({ code: 'auth/operation-not-supported-in-this-environment' }), 'Não foi possível concluir. Tente novamente.');
  assert.equal(M.errorMessage({ code: 'auth/unauthorized-domain' }), 'Este endereço do site ainda não está autorizado no Firebase.');
  assert.equal(M.errorMessage({ code: 'auth/popup-blocked' }), 'O navegador bloqueou a janela do Google. Permita pop-ups e tente de novo.');
});

// ── Login com Google por redirecionamento (sem popup) ─────────────────────
test('google: login usa signInWithRedirect, sem popup; e-mail não muda', () => {
  // O popup falha em todo lugar com auth/internal-error, sem abrir a janela
  // do Google, mesmo com domínio autorizado, provedor ativado e origens JS
  // do cliente OAuth conferidas (2026-12-10). O fluxo passa a ser o
  // redirecionamento, recomendado pelo Firebase para celular.
  const login = sliceFn(firebase, 'export async function loginWithGoogle()', 'export async function sendReset(');
  assert.match(login, /await persist\(true\)/);
  assert.match(login, /new authM\.GoogleAuthProvider\(\)/);
  assert.match(login, /provider\.setCustomParameters\(\{ prompt: 'select_account' \}\)/);
  assert.match(login, /await authM\.signInWithRedirect\(auth, provider\)/);
  assert.equal(login.includes('signInWithPopup'), false);
  // O login por e-mail não muda: não usa o fluxo de redirecionamento.
  const email = sliceFn(firebase, 'export async function loginWithEmail(', 'export async function loginWithGoogle()');
  assert.match(email, /await authM\.signInWithEmailAndPassword\(auth, M\.normalizeEmail\(email\), password\)/);
  assert.equal(email.includes('signInWithRedirect'), false);
  assert.equal(email.includes('getRedirectResult'), false);
});

test('google: completeGoogleRedirect devolve o usuário, null sem retorno, e guarda o vínculo', () => {
  const fn = sliceFn(firebase, 'export async function completeGoogleRedirect()', 'export async function sendReset(');
  assert.match(fn, /export async function completeGoogleRedirect\(\) \{/);
  assert.match(fn, /await authM\.getRedirectResult\(auth\)/);
  assert.match(fn, /if \(!res\?\.user\) return null;/);
  assert.match(fn, /setHint\(true\)/);
  assert.match(fn, /return \{ user: res\.user, isNew: !!authM\.getAdditionalUserInfo\(res\)\?\.isNewUser \};/);
  // Conta existente com outra credencial: mesma guarda do popup, para o
  // login por senha vincular o Google à mesma conta.
  assert.match(fn, /if \(e\?\.code === 'auth\/account-exists-with-different-credential'\) \{/);
  assert.match(fn, /pendingLink = \{ credential: authM\.GoogleAuthProvider\.credentialFromError\(e\), email: e\.customData\?\.email \|\| '' \};/);
  assert.match(fn, /throw e;/);
});

test('google: retorno do redirecionamento roteia como afterAuth e erro aparece com o código', () => {
  // O retorno é processado no renderAuthRoute, nas telas com botão do
  // Google e sem usuário; sucesso usa o mesmo destino do afterAuth
  // (perfil ou completar-perfil) e o erro vai para a tela com o código.
  const route = sliceFn(authUi, 'export async function renderAuthRoute(', 'function titleFor(');
  assert.match(route, /if \(!user && \(path === '\/entrar' \|\| path === '\/cadastro'\)\) \{/);
  assert.match(route, /const redir = await F\.completeGoogleRedirect\(\)/);
  assert.match(route, /if \(redir\?\.user\) \{/);
  assert.match(route, /user = redir\.user;/);
  assert.match(route, /catch \(e\) \{ redirectError = e; \}/);
  // Sucesso vai ao perfil (ou ao quadro de senha se a conta veio do Google sem senha) ou ao completar-perfil.
  assert.match(route, /case '\/entrar': if \(user\) return go\(safeNext\(host\) \|\| \(complete \? \(googleJustDone && !F\.hasPassword\(user\) \? '\/perfil\?senha=1' : '\/perfil'\) : '\/completar-perfil'\)\); viewLogin\(host\); return showRedirectError\(redirectError\);/);
  assert.match(route, /case '\/cadastro': if \(user\) return go\(complete \? \(googleJustDone && !F\.hasPassword\(user\) \? '\/perfil\?senha=1' : '\/perfil'\) : '\/completar-perfil'\); viewRegister\(host\); return showRedirectError\(redirectError\);/);
  const helper = sliceFn(authUi, 'function showRedirectError(', 'async function googleFlow(');
  assert.ok(helper.includes("showMsg('err', M.errorMessage(e) + (e?.code ? ` (${e.code})` : ''))"));
  assert.match(helper, /if \(e\?\.code === 'auth\/account-exists-with-different-credential'\) return;/);
  assert.match(helper, /if \(!M\.isSilentError\(e\)\)/);
  // googleFlow só inicia o redirecionamento — não espera usuário de volta.
  const flow = sliceFn(authUi, 'async function googleFlow(', '// ── Entrar');
  assert.match(flow, /await F\.loginWithGoogle\(\);/);
  assert.equal(flow.includes('afterAuth(host, user)'), false);
  assert.equal(flow.includes('const { user } = await F.loginWithGoogle()'), false);
  assert.match(flow, /busy\(form, true, 'Abrindo o Google…'\)/);
});

test('google: authDomain é o domínio do site (mesma origem) — sem ele o redirecionamento quebra', () => {
  // 2026-12-11: com authDomain no firebaseapp.com (origem cruzada), os
  // navegadores modernos particionam o armazenamento do iframe de ajuda
  // (__/auth/iframe) e o handler devolve "missing initial state"; o
  // getRedirectResult falha com auth/internal-error. A correção é usar o
  // próprio domínio como authDomain (Opção 1 do guia oficial do Firebase
  // para signInWithRedirect) — o domínio já serve o handler do Firebase.
  const authDomain = /authDomain: '([^']+)'/.exec(config)?.[1];
  assert.equal(authDomain, 'horizontenews.app.br');
  const siteUrl = /siteUrl: '([^']+)'/.exec(config)?.[1];
  assert.equal(new URL(siteUrl).host, authDomain);
  // O handler que o Google precisa ter autorizado como URI de
  // redirecionamento no cliente OAuth (Google Cloud Console).
  assert.equal(`https://${authDomain}/__/auth/handler`, 'https://horizontenews.app.br/__/auth/handler');
});

// ── Conta sem senha depois do Google (2026-12-11) ────────────────────────
test('google: volta do redirecionamento sem senha na conta leva ao quadro "Definir senha"', () => {
  // Conta com e-mail não verificado perde o provedor de senha quando o dono
  // entra pelo Google; o app só entra com e-mail+senha. Depois do Google, o
  // portal leva direto ao quadro de senha (a mesma conta, sem redefinir).
  const route = sliceFn(authUi, 'let googleJustDone', 'function titleFor');
  assert.match(route, /googleJustDone = true/);
  assert.match(route, /googleJustDone && !F\.hasPassword\(user\) \? '\/perfil\?senha=1' : '\/perfil'/);
  // /entrar com ?next= continua mandando para o destino pedido.
  assert.match(route, /case '\/entrar': if \(user\) return go\(safeNext\(host\) \|\|/);
  const view = sliceFn(authUi, 'async function viewProfile', '// ── Ranking');
  assert.match(view, /get\('senha'\) === '1'/);
  assert.match(view, /getElementById\('pwbox'\)/);
});

test('app: cadastro por e-mail envia a verificação (conta verificada mantém a senha ao usar o Google)', () => {
  const dart = fs.readFileSync(new URL('../../lib/screens/register_screen.dart', import.meta.url), 'utf8');
  const i = dart.indexOf('saveRegistrationData');
  assert.ok(i > 0);
  const after = dart.slice(i, dart.indexOf('AppRoutes.home', i));
  assert.match(after, /user\.sendEmailVerification\(\)/);
});
