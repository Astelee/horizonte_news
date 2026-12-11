// Telas de conta do portal: entrar, cadastro, recuperar senha, completar perfil, perfil e ranking.
// Carregado sob demanda (só quando o visitante usa alguma tela de conta).
import { CONFIG } from './config.js';
import * as M from './user-model.js';
import * as F from './firebase.js';
import { buildProgress, clampLevel, levelTitle, rarityLabel, levelFromXp, levelColor, levelGradient } from './levels.js';
import { auraExtent, activateAuras } from './aura.js';
import { petCardHtml, paintPetCanvases } from './pets.js';
import { missionsHtml, emblemsHtml, nextLevelPreviewHtml, premiumSectionHtml, accountActionsHtml, canShowAge, iconSvg } from './profile-sections.js';
import { deleteOwnAccount } from './account-delete.js';
import { parseNameStyle, styledNameHtml, paintNameCanvases, stopNameCanvases, openNameStyleSelector } from './name-style.js';
import { MEDAL_COLORS, PODIUM_HEIGHTS, PODIUM_AVATAR_SIZES, podiumModel, myPositionModel, petInlineHtml, petTagHtml, subscriberBadgeHtml, activePremiumTier, startRankingParticles } from './ranking.js';
import { esc, imgUrl } from './render.js';
import { doCheckin, claimMissionReward } from './xp.js';
import { showToast } from './toast.js';
import { fetchPublicRanking } from './api.js';
import { createLevelUpTracker } from './level-up.js';
import { premiumAvatarByKey, premiumAvatarCanvasHtml, paintPremiumAvatarCanvases, startPremiumAvatarAnim, activePremiumAvatarFor } from './premium-avatars.js';
import { startAvatarPhotoCycles } from './avatar-cycle.js';

const PROTECTED_NEXT = /^\/(?!\/)[A-Za-z0-9/_\-?=&%.]*$/;
const ICON_USER = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>';
const ICON_PALETTE = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18c1.2 0 2-.8 2-2 0-1.2-1-2-1-3 0-1.5 1.5-2.5 3-2.5H17a4 4 0 0 0 4-4c0-3.6-4-6.5-9-6.5z" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="7.5" cy="10.5" r="1.3" fill="currentColor"/><circle cx="12" cy="7.5" r="1.3" fill="currentColor"/><circle cx="16.5" cy="10.5" r="1.3" fill="currentColor"/></svg>';
const GOOGLE_G = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.6 5.6 0 0 1-2.4 3.7v3h3.9c2.3-2.1 3.5-5.2 3.5-8.9z"/><path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24z"/><path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.3a12 12 0 0 0 0 10.8l4-3.1z"/><path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.8 3.6-4.9 6.7-4.9z"/></svg>';

// ── Avatar com aura de nível ────────────────────────────────────────────────
const initials = (name) => (String(name || '').trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join('') || '?').toUpperCase();

// Chave do avatar Premium vigente de um doc users_xp (ou de uma linha do
// ranking): equipado + assinatura ativa + tier suficiente (app_avatar.dart
// + xp_service.dart:168). null quando não há avatar Premium para exibir.
const pavKey = (d) => activePremiumAvatarFor({ equippedKey: d?.equippedPremiumAvatarId, xp: d })?.key || null;

export function avatarHtml({ level, size, photoUrl, name, aura = true, premiumAvatarId = null }) {
  const lv = clampLevel(level);
  const total = Math.round(size * (1 + 2 * auraExtent(lv, size)));
  const pav = premiumAvatarId ? premiumAvatarByKey(premiumAvatarId) : null;
  const photoImg = photoUrl && /^https:\/\//i.test(photoUrl)
    ? `<img src="${esc(imgUrl(photoUrl, size * 2))}" alt="" width="${size}" height="${size}" loading="lazy" decoding="async">`
    : '';
  // Com avatar Premium equipado E foto, os dois se alternam em loop
  // (app_avatar.dart _PremiumAvatarPhotoCycle): a foto fica por baixo e
  // o avatar some/reaparece em fade — ver avatar-cycle.js. Sem foto,
  // só o avatar; sem avatar Premium, foto ou iniciais (como antes).
  const cycle = !!(pav && photoImg);
  const img = cycle
    ? `${photoImg}<span class="av__premium-layer" aria-hidden="true">${premiumAvatarCanvasHtml(pav, size)}</span>`
    : pav ? premiumAvatarCanvasHtml(pav, size)
      : photoImg || `<span class="av__ini" style="font-size:${Math.round(size * 0.38)}px">${esc(initials(name))}</span>`;
  return `<span class="av" style="width:${total}px;height:${total}px">`
    + (aura ? `<canvas data-aura data-level="${lv}" data-avatar="${size}" aria-hidden="true"></canvas>` : '')
    + `<span class="av__img${cycle ? ' av__img--cycle' : ''}"${cycle ? ' data-avatar-cycle' : ''} style="width:${size}px;height:${size}px">${img}</span></span>`;
}
const displayNameOf = (d, user) => (d?.displayName || '').trim() || (d?.username || '').trim() || user?.displayName || 'Usuário';

// ── Utilidades de formulário ────────────────────────────────────────────────
function field({ id, label, type = 'text', autocomplete = '', value = '', extra = '', hint = '', prefix = '' }) {
  const pw = type === 'password';
  return `<div class="field"><label for="${id}">${label}</label>
    <div class="field__row${prefix ? ' field__row--prefixed' : ''}">${prefix ? `<span class="field__prefix" aria-hidden="true">${prefix}</span>` : ''}<input id="${id}" name="${id}" type="${type}" value="${esc(value)}" autocomplete="${autocomplete}" ${extra} aria-describedby="err-${id}${hint ? ` hint-${id}` : ''}">
    ${pw ? `<button type="button" class="pw-toggle" data-toggle="${id}" aria-label="Mostrar senha">Mostrar</button>` : ''}</div>
    ${hint ? `<p class="field__hint" id="hint-${id}">${hint}</p>` : ''}<p class="field__err" id="err-${id}" role="alert" hidden></p></div>`;
}
const alertBox = () => '<div class="alert" id="msg" role="alert" hidden></div>';

function showMsg(kind, text) {
  const el = document.getElementById('msg'); if (!el) return;
  el.className = `alert alert--${kind}`; el.textContent = text; el.hidden = !text;
  if (text) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
function setErr(id, text) {
  const err = document.getElementById(`err-${id}`), input = document.getElementById(id);
  if (!err) return;
  err.textContent = text || ''; err.hidden = !text;
  input?.setAttribute('aria-invalid', text ? 'true' : 'false');
}
function busy(form, on, label) {
  const btn = form.querySelector('button[type="submit"]'); if (!btn) return;
  if (on) { btn.dataset.label = btn.textContent; btn.textContent = label; } else if (btn.dataset.label) btn.textContent = btn.dataset.label;
  form.querySelectorAll('button, input').forEach((el) => { el.disabled = on; });
}
function bindPasswordToggles(root) {
  root.querySelectorAll('[data-toggle]').forEach((b) => b.addEventListener('click', () => {
    const input = document.getElementById(b.dataset.toggle), show = input.type === 'password';
    input.type = show ? 'text' : 'password'; b.textContent = show ? 'Ocultar' : 'Mostrar';
    b.setAttribute('aria-label', show ? 'Ocultar senha' : 'Mostrar senha');
  }));
}
const maxBirth = () => { const d = new Date(); d.setFullYear(d.getFullYear() - M.MIN_AGE); return d.toISOString().slice(0, 10); };
const termsLabel = '<a href="/termos" target="_blank" rel="noopener">Termos de Uso</a> e a <a href="/privacidade" target="_blank" rel="noopener">Política de Privacidade</a>';
const safeNext = (host) => { const n = new URLSearchParams(location.search).get('next'); return n && PROTECTED_NEXT.test(n) ? n : ''; };

function shell(title, subtitle, body) {
  return `<div class="wrap narrow"><section class="auth" aria-labelledby="auth-title">
    <h1 id="auth-title" class="auth__title">${title}</h1><p class="auth__sub">${subtitle}</p>${body}</section></div>`;
}
const googleButton = (label) => `<button type="button" class="btn btn--google" id="google">${GOOGLE_G}<span>${label}</span></button>`;
const sdkError = () => `<div class="wrap"><div class="empty"><h2>Não foi possível carregar sua conta</h2><p>Verifique sua conexão e tente novamente.</p><button class="btn" data-retry>Tentar novamente</button></div></div>`;

// ── Cabeçalho (botão da conta) ──────────────────────────────────────────────
export async function refreshHeader() {
  const el = document.getElementById('account'); if (!el) return;
  let user = null;
  try { user = await F.currentUser(); } catch { return; }
  if (!user) { el.href = '/entrar'; el.innerHTML = ICON_USER; el.setAttribute('aria-label', 'Entrar'); el.classList.remove('ibtn--acc'); return; }
  const xp = await F.getXpProfile(user.uid).catch(() => null);
  el.href = '/perfil'; el.setAttribute('aria-label', 'Minha conta'); el.classList.add('ibtn--acc');
  el.innerHTML = avatarHtml({ level: buildProgress(xp || {}).level, size: 30, photoUrl: xp?.photoUrl, name: displayNameOf(xp, user), premiumAvatarId: pavKey(xp) });
  activateAuras(el);
  paintPremiumAvatarCanvases(el);
  startPremiumAvatarAnim();
  startAvatarPhotoCycles();
}
export async function initHeader() {
  // Sem porta de indício de sessão: a página pode abrir deslogada e o
  // usuário entrar nela (o Google devolve o login por redirecionamento,
  // com a página recarregada) — o botão do cabeçalho precisa virar o
  // avatar na hora, e voltar a "Entrar" ao sair.
  try { await F.onUserChange(() => refreshHeader()); } catch { /* sem SDK: mantém "Entrar" */ }
}

// ── Roteador das telas de conta ─────────────────────────────────────────────
export async function renderAuthRoute(path, host) {
  const { $app, setMeta, current } = host;
  // O ranking é público (Top 10 sem login) e pode ser indexado; as demais
  // telas de conta continuam fora do índice.
  setMeta({ title: titleFor(path), path, robots: path === '/ranking' ? 'index,follow' : 'noindex,nofollow' });
  $app.innerHTML = '<div class="wrap narrow"><div class="skel skel--title"></div><div class="skel skel--hero"></div></div>';
  let user;
  try { user = await F.currentUser(); } catch { if (current()) $app.innerHTML = sdkError(); return; }
  if (!current()) return;

  const go = (to) => host.navigate(to);
  let xp = null;
  if (user) { try { xp = await F.getXpProfile(user.uid); } catch { /* segue sem perfil */ } if (!current()) return; }

  // Retorno do login com Google por redirecionamento (2026-12-10: o popup
  // falha em todo lugar com auth/internal-error; o fluxo agora é redirect).
  // Se o Google concluiu, a sessão já está em `user` e o roteamento abaixo
  // faz exatamente o que afterAuth fazia; se o Google devolveu um erro, ele
  // só aparece aqui — mostra na tela de login, com o código do Firebase.
  // Só vale nas telas com botão do Google e sem usuário (com usuário, o
  // retorno já foi processado e não há erro a mostrar).
  let redirectError = null;
  let googleJustDone = false; // acabou de voltar do Google (usado para levar ao quadro de senha)
  if (!user && (path === '/entrar' || path === '/cadastro')) {
    try {
      const redir = await F.completeGoogleRedirect();
      if (redir?.user) {
        user = redir.user;
        googleJustDone = true;
        try { xp = await F.getXpProfile(user.uid); } catch { /* segue sem perfil */ }
        if (!current()) return;
      }
    } catch (e) { redirectError = e; }
  }
  const complete = F.profileIsComplete(xp);

  switch (path) {
    case '/entrar': if (user) return go(safeNext(host) || (complete ? (googleJustDone && !F.hasPassword(user) ? '/perfil?senha=1' : '/perfil') : '/completar-perfil')); viewLogin(host); return showRedirectError(redirectError);
    case '/cadastro': if (user) return go(complete ? (googleJustDone && !F.hasPassword(user) ? '/perfil?senha=1' : '/perfil') : '/completar-perfil'); viewRegister(host); return showRedirectError(redirectError);
    case '/recuperar-senha': return viewReset(host);
    case '/completar-perfil': if (!user) return go('/entrar'); if (complete) return go('/perfil'); return viewComplete(host, user);
    case '/perfil': if (!user) return go('/entrar?next=/perfil'); if (!complete) return go('/completar-perfil'); return viewProfile(host, user, xp);
    case '/ranking': return viewRanking(host, user, xp);
    default: return go('/');
  }
}
function titleFor(path) {
  return ({ '/entrar': 'Entrar', '/cadastro': 'Criar conta', '/recuperar-senha': 'Esqueceu sua senha?', '/completar-perfil': 'Completar cadastro', '/perfil': 'Meu perfil', '/ranking': 'Ranking' })[path] || 'Conta';
}

async function afterAuth(host, user) {
  await refreshHeader();
  let xp = null; try { xp = await F.getXpProfile(user.uid); } catch { /* ignora */ }
  host.navigate(F.profileIsComplete(xp) ? (safeNext(host) || '/perfil') : '/completar-perfil');
}

// Erro devolvido pelo Google no retorno do redirecionamento: mostra na
// tela com o código do Firebase (mesmo formato do googleFlow); conta
// existente com outra credencial vira o aviso de vínculo (pendingLink,
// exibido pelo viewLogin), sem mensagem de erro.
function showRedirectError(e) {
  if (!e) return;
  if (e?.code === 'auth/account-exists-with-different-credential') return;
  if (!M.isSilentError(e)) showMsg('err', M.errorMessage(e) + (e?.code ? ` (${e.code})` : ''));
}

async function googleFlow(host, form) {
  // Login com Google por redirecionamento (2026-12-10): o popup falhava em
  // todo lugar com auth/internal-error. Aqui só se INICIA o fluxo — a página
  // sai para o Google e volta para a mesma tela; o login se completa no
  // renderAuthRoute (completeGoogleRedirect). Se o redirecionamento nem
  // começar (erro antes de sair), mostra o erro com o código, como antes.
  busy(form, true, 'Abrindo o Google…'); showMsg('info', '');
  try {
    await F.loginWithGoogle();
  } catch (e) {
    if (e?.code === 'auth/account-exists-with-different-credential') { viewLogin(host); return; } // mostra o aviso de vínculo
    if (!M.isSilentError(e)) showMsg('err', M.errorMessage(e) + (e?.code ? ` (${e.code})` : ''));
    busy(form, false);
  }
}

// ── Entrar ──────────────────────────────────────────────────────────────────
// Espelha login_screen.dart: "LOGIN" / "Entre com seus dados", E-MAIL,
// SENHA, "Lembrar login" (desmarcado por padrão, como no app), "Esqueceu
// a senha?", botão ENTRAR, "Não tem uma conta? Cadastre-se". A única
// diferença é o botão "Entrar com Google", que só o portal tem.
function viewLogin(host) {
  const pending = F.hasPendingGoogleLink();
  const remembered = F.getRememberedEmail();
  const emailValue = F.pendingLinkEmail() || remembered;
  host.$app.innerHTML = shell('LOGIN', 'Entre com seus dados', `
    ${pending ? '<div class="alert alert--info">Já existe uma conta com este e-mail. Entre com sua senha para vincular o Google à mesma conta.</div>' : ''}
    ${alertBox()}
    <form id="form" novalidate>
      ${field({ id: 'email', label: 'E-MAIL', type: 'email', autocomplete: 'email', value: emailValue, extra: 'inputmode="email" autocapitalize="off" placeholder="seu@email.com" required' })}
      ${field({ id: 'password', label: 'SENHA', type: 'password', autocomplete: 'current-password', extra: 'placeholder="••••••••" required' })}
      <div class="auth__row"><label class="check"><input type="checkbox" id="remember"${remembered ? ' checked' : ''}> Lembrar login</label>
        <a href="/recuperar-senha" data-link>Esqueceu a senha?</a></div>
      <button class="btn auth__submit" type="submit">ENTRAR</button>
    </form>
    ${pending ? '' : `<p class="auth__or"><span>ou</span></p>${googleButton('Entrar com Google')}`}
    <p class="auth__alt">Não tem uma conta? <a href="/cadastro" data-link>Cadastre-se</a></p>`);
  const form = document.getElementById('form');
  bindPasswordToggles(host.$app);
  document.getElementById('google')?.addEventListener('click', () => googleFlow(host, form));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = form.email.value, password = form.password.value;
    const e1 = M.validateEmail(email), e2 = M.validatePassword(password);
    setErr('email', e1); setErr('password', e2);
    if (e1 || e2) { (e1 ? form.email : form.password).focus(); return; }
    busy(form, true, 'ENTRANDO…'); showMsg('info', '');
    try {
      const user = await F.loginWithEmail({ email, password, remember: form.remember.checked });
      await afterAuth(host, user);
    } catch (err) { showMsg('err', M.errorMessage(err)); busy(form, false); }
  });
}

// ── Cadastro ────────────────────────────────────────────────────────────────
// Ordem e rótulos do app (register_screen.dart): ID → e-mail → nascimento →
// senha → confirmar senha → termos. O app NÃO pede nome de exibição no
// cadastro (o nome é escolhido depois, nas configurações) — o /cadastro do
// portal também não pede mais. A tela /completar-perfil (só do portal,
// para o primeiro acesso com Google) mantém o nome, pelo profileFields.
function usernameField(prefill = {}) {
  return `
    ${field({ id: 'username', label: 'SEU ID DE USUÁRIO', autocomplete: 'username', value: prefill.username || '', extra: 'maxlength="20" autocapitalize="off" spellcheck="false" placeholder="ex: joaozinho123" required', prefix: '@', hint: 'Será usado para te identificar nos comentários e no ranking.' })}
    <p class="field__status" id="username-status" aria-live="polite"></p>`;
}
function birthDateField() {
  return `${field({ id: 'birthDate', label: 'DATA DE NASCIMENTO', type: 'date', autocomplete: 'bday', extra: `max="${maxBirth()}" required`, hint: `Idade mínima: ${M.MIN_AGE} anos. Guardada só na sua área privada.` })}`;
}
function profileFields(prefill = {}) {
  return `
    ${field({ id: 'displayName', label: 'Nome de exibição', autocomplete: 'name', value: prefill.displayName || '', extra: 'maxlength="40" required', hint: 'Como seu nome aparece no ranking.' })}
    ${usernameField(prefill)}
    ${birthDateField()}`;
}
function termsField() {
  // Texto do app ("Concordo com os Termos de Serviço..."), com o nome do
  // documento do portal ("Termos de Uso", pages.js).
  return `<div class="field"><label class="check"><input type="checkbox" id="terms"> <span>Concordo com os ${termsLabel}.</span></label><p class="field__err" id="err-terms" role="alert" hidden></p></div>`;
}
function bindUsernameCheck(form) {
  let timer = 0, seq = 0;
  const status = document.getElementById('username-status');
  form.username.addEventListener('input', () => {
    clearTimeout(timer); const my = ++seq;
    const v = form.username.value, err = M.validateUsername(v);
    status.className = 'field__status'; setErr('username', '');
    if (!v) { status.textContent = ''; return; }
    if (err) { status.textContent = err; status.classList.add('is-bad'); return; }
    status.textContent = 'Verificando…';
    timer = setTimeout(async () => {
      try {
        const free = await F.usernameAvailable(v);
        if (my !== seq) return;
        status.textContent = free ? '✓ ID disponível!' : '✗ Este ID já está em uso.';
        status.classList.add(free ? 'is-ok' : 'is-bad');
      } catch { if (my === seq) status.textContent = ''; }
    }, 450);
  });
}
function readProfile(form) {
  // O /cadastro não tem campo de nome (como no app): displayName fica ''.
  return { displayName: form.displayName ? form.displayName.value : '', username: form.username.value, birthDate: form.birthDate.value, terms: form.terms.checked };
}
function validateProfile(v, { withName = true } = {}) {
  const errs = { username: M.validateUsername(v.username), birthDate: M.validateBirthDate(v.birthDate), terms: M.validateTerms(v.terms) };
  if (withName) errs.displayName = M.validateDisplayName(v.displayName);
  for (const [k, msg] of Object.entries(errs)) setErr(k, msg);
  return errs;
}
// O app só deixa enviar o cadastro com um ID confirmado disponível
// (register_screen.dart: _usernameAvailable). Confere antes de enviar,
// para devolver a mensagem do app em vez do erro do servidor.
async function ensureUsernameAvailable(form, username) {
  let free = false;
  try { free = await F.usernameAvailable(username); } catch { free = false; }
  if (!free) {
    setErr('username', 'Escolha um ID de usuário disponível.');
    const status = document.getElementById('username-status');
    if (status) { status.textContent = '✗ Este ID já está em uso.'; status.classList.add('is-bad'); }
    form.username.focus();
  }
  return free;
}

function viewRegister(host) {
  host.$app.innerHTML = shell('CRIAR CONTA', 'Cadastre-se para interagir e salvar notícias', `
    ${alertBox()}
    <form id="form" novalidate>
      <input type="text" name="website" class="hp" tabindex="-1" autocomplete="off" aria-hidden="true">
      ${usernameField()}
      ${field({ id: 'email', label: 'E-MAIL', type: 'email', autocomplete: 'email', extra: 'inputmode="email" autocapitalize="off" placeholder="seu@email.com" required' })}
      ${birthDateField()}
      ${field({ id: 'password', label: 'SENHA', type: 'password', autocomplete: 'new-password', extra: 'placeholder="••••••••" required' })}
      ${field({ id: 'confirm', label: 'CONFIRMAR SENHA', type: 'password', autocomplete: 'new-password', extra: 'placeholder="••••••••" required' })}
      <p class="field__status" id="confirm-status" aria-live="polite"></p>
      ${termsField()}
      <button class="btn auth__submit" type="submit">CRIAR CONTA</button>
    </form>
    <p class="auth__or"><span>ou</span></p>${googleButton('Continuar com Google')}
    <p class="auth__alt">Já tem uma conta? <a href="/entrar" data-link>Entrar</a></p>`);
  const form = document.getElementById('form');
  bindPasswordToggles(host.$app); bindUsernameCheck(form);
  document.getElementById('google').addEventListener('click', () => googleFlow(host, form));
  // "As senhas coincidem" ao vivo, como no app (register_screen.dart).
  const confirmStatus = document.getElementById('confirm-status');
  const checkMatch = () => {
    const ok = form.confirm.value && form.password.value === form.confirm.value;
    confirmStatus.textContent = ok ? '✓ As senhas coincidem' : '';
    confirmStatus.classList.toggle('is-ok', !!ok);
  };
  form.password.addEventListener('input', checkMatch);
  form.confirm.addEventListener('input', checkMatch);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (form.website.value) return; // anti-spam (campo invisível)
    const v = readProfile(form);
    const errs = validateProfile(v, { withName: false });
    errs.email = M.validateEmail(form.email.value); setErr('email', errs.email);
    errs.password = M.validatePassword(form.password.value); setErr('password', errs.password);
    errs.confirm = M.validateConfirm(form.password.value, form.confirm.value); setErr('confirm', errs.confirm);
    const first = Object.keys(errs).find((k) => errs[k]);
    if (first) { document.getElementById(first)?.focus(); return; }
    if (!(await ensureUsernameAvailable(form, v.username))) return;
    busy(form, true, 'Criando conta…'); showMsg('info', '');
    try {
      await F.registerWithEmail({ email: form.email.value, password: form.password.value, username: v.username, birthDate: v.birthDate });
      await refreshHeader();
      host.navigate('/perfil?novo=1');
    } catch (err) {
      if (!M.isSilentError(err)) showMsg('err', M.errorMessage(err));
      if (err?.code === 'username-taken') setErr('username', M.errorMessage(err));
      busy(form, false);
    }
  });
}

// ── Completar cadastro (primeiro acesso com Google, ou conta sem ID) ────────
// Mostra QUAL conta está conectada: concluir o cadastro com a conta errada
// criaria uma conta separada, sem o nível e o XP do aplicativo (2026-12-10).
// Quem já tem conta no app entra direto no perfil (profileIsComplete) e
// nunca cai aqui; esta tela é só para conta realmente nova.
function viewComplete(host, user) {
  host.$app.innerHTML = shell('Complete seu cadastro', `Falta pouco, ${esc((user.displayName || '').split(' ')[0] || 'leitor')}! Escolha seu ID e confirme seus dados para usar o ranking.`, `
    ${alertBox()}
    <div class="auth__account" role="status"><span class="muted">Conta conectada:</span> <strong>${esc(user.email || 'sem e-mail')}</strong>
      <p class="muted">Se este não for o e-mail da sua conta do aplicativo, saia e entre com a conta certa: concluir o cadastro aqui criaria uma conta separada, sem o seu nível e XP.</p></div>
    <form id="form" novalidate>
      ${profileFields({ displayName: user.displayName || '', username: M.suggestUsername(user.email, user.displayName) })}
      ${termsField()}
      <button class="btn auth__submit" type="submit">Concluir cadastro</button>
    </form>
    <p class="auth__alt"><a href="#" id="leave">Sair e usar outra conta</a></p>`);
  const form = document.getElementById('form');
  bindUsernameCheck(form); form.username.dispatchEvent(new Event('input'));
  document.getElementById('leave').addEventListener('click', async (e) => { e.preventDefault(); await F.logout(); await refreshHeader(); host.navigate('/entrar'); });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = readProfile(form), errs = validateProfile(v);
    const first = Object.keys(errs).find((k) => errs[k]);
    if (first) { document.getElementById(first)?.focus(); return; }
    if (!(await ensureUsernameAvailable(form, v.username))) return;
    busy(form, true, 'Salvando…'); showMsg('info', '');
    try {
      await F.createProfile(user, { username: v.username, displayName: v.displayName, birthDate: v.birthDate });
      if (!user.emailVerified) { try { await F.resendVerification(); } catch { /* opcional */ } }
      await refreshHeader();
      host.navigate('/perfil?novo=1');
    } catch (err) {
      showMsg('err', M.errorMessage(err));
      if (err?.code === 'username-taken') setErr('username', M.errorMessage(err));
      busy(form, false);
    }
  });
}

// ── Recuperar senha ─────────────────────────────────────────────────────────
// Espelha forgot_password_screen.dart: "Esqueceu sua senha?", "SEU E-MAIL",
// botão "Receber link de recuperação" e o estado "Link enviado!".
// Divergência DELIBERADA do app, por segurança: o portal não revela se o
// e-mail existe — o sucesso é o mesmo para qualquer e-mail (o app mostra
// "Nenhuma conta encontrada com este e-mail.").
function viewReset(host) {
  host.$app.innerHTML = shell('Esqueceu sua senha?', 'Informe seu e-mail e enviaremos um link para redefinição.', `
    ${alertBox()}
    <form id="form" novalidate>
      ${field({ id: 'email', label: 'SEU E-MAIL', type: 'email', autocomplete: 'email', extra: 'inputmode="email" autocapitalize="off" placeholder="voce@email.com" required' })}
      <button class="btn auth__submit" type="submit">Receber link de recuperação</button>
    </form>
    <p class="auth__alt"><a href="/entrar" data-link>Voltar ao login</a></p>`);
  const form = document.getElementById('form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = M.validateEmail(form.email.value); setErr('email', err);
    if (err) { form.email.focus(); return; }
    busy(form, true, 'Enviando…'); showMsg('info', '');
    try {
      await F.sendReset(form.email.value);
      host.$app.innerHTML = shell('Link enviado!', 'Se existir uma conta com este e-mail, você receberá o link em instantes.', `
        <p class="auth__sub">Verifique também sua caixa de spam.</p>
        <p class="auth__alt"><a class="btn btn--ghost" href="/entrar" data-link>Voltar ao login</a></p>`);
    } catch (e2) { showMsg('err', M.errorMessage(e2)); busy(form, false); }
  });
}

// ── Resgate de missão diária ──────────────────────────────────────────────
// Orquestra o botão RESGATAR do card de missões (profile-sections.js):
// desabilita durante o voo, chama POST /v1/xp/mission/claim e avisa o
// resultado com o toast compartilhado. O repaint via watchXpProfile já
// atualiza o card (o botão vira o selo "Resgatado ✓") — nada aqui repinta
// na mão. Em sucesso o botão fica desabilitado até o repaint trocá-lo;
// em falha ele reabilita para tentar de novo.
export async function handleMissionClaim(button, { claim = claimMissionReward, toast = showToast } = {}) {
  const mission = button?.dataset?.mission;
  if (!mission || button.disabled) return false;
  button.disabled = true;
  let res = null;
  try { res = await claim(mission); } catch { res = null; }
  if (!res) {
    toast('Sem conexão. Tente novamente.');
    button.disabled = false;
    return false;
  }
  if (res.ok && res.credited) {
    toast(`+${res.xp} XP resgatado!`);
    return true;
  }
  if (res.reason === 'already_claimed' || res.reason === 'already_credited') toast('Recompensa já resgatada.');
  else if (res.reason === 'not_completed') toast('Missão ainda não concluída.');
  else toast('Não foi possível resgatar agora. Tente novamente.');
  button.disabled = false;
  return false;
}

// ── Perfil ──────────────────────────────────────────────────────────────────
const fmtTime = (s) => { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return h > 0 ? `${h}h ${m}min` : `${m}min`; };
const nf = (n) => new Intl.NumberFormat('pt-BR').format(n || 0);
const num = (v) => Math.max(0, Math.trunc(Number(v) || 0));

const ICON_CAMERA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm7-10h-2.6l-1.7-2.6A1 1 0 0 0 13.9 2H10a1 1 0 0 0-.8.4L7.6 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2Z"/></svg>';

// Atalho para a galeria de avatares Premium (app: ícone wandMagicSparkles no
// canto superior direito do avatar, profile_screen.dart:_buildProfileHeader).
const ICON_WAND = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 20 14.5 9.5"/><path d="M17 3l.9 2.1L20 6l-2.1.9L17 9l-.9-2.1L14 6l2.1-.9z" fill="currentColor" stroke="none"/><path d="M20.5 11l.5 1.2 1.2.5-1.2.5-.5 1.2-.5-1.2-1.2-.5 1.2-.5z" fill="currentColor" stroke="none"/></svg>';
const ICON_FIRE = '<svg class="pf-ic" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2c1 3.5 4.5 5.5 4.5 10a4.5 4.5 0 0 1-9 0c0-2 1-3.2 2-4.3.3 1.3 1 2 1.7 2.3C11.2 7.5 10.8 4.8 12 2z"/></svg>';

function liveProfileHtml(d, user, rank, approvalStatus = null) {
  const p = buildProgress(d), stats = d.stats || {};
  const nameStyle = parseNameStyle(d?.nameStyle, d);
  const lc = levelColor(p.level), [g1, g2] = levelGradient(p.level);
  const premiumOn = activePremiumTier(d) !== 'none';
  // Posição do atalho de avatares Premium: centro + (0,8·R + 8) em x e −y, com R = raio
  // total do avatar+aura (profile_screen.dart: avatarRadius * 0.8 + 8).
  const avR = Math.round(84 * (1 + 2 * auraExtent(clampLevel(p.level), 84))) / 2;
  const title = (typeof d.customTitle === 'string' && d.customTitle.trim()) || levelTitle(p.level);
  // Cartão de estatística do app (_AnimatedStatCard): ícone + número + rótulo
  // em 2 linhas, tudo na cor do cartão (borda 25%, brilho 5%).
  const stat = (label, value, color, icon) => `<div class="stat" style="--stat-c:${color}">${icon}<strong>${value}</strong><span>${label}</span></div>`;
  // O avatar é um botão (ícone de câmera): abre o sheet "Trocar / Remover
  // foto" (profile_edit_sheets.dart:640-717). O selo aparece enquanto a
  // foto enviada aguarda aprovação da equipe (avatarApprovals/{uid}).
  // Cabeçalho centralizado como o do app: avatar (84 px) → nome (+ selo de
  // assinante + paleta) → @id → pílula do título no gradiente do nível +
  // PetTag. Cores do nível chegam por variáveis CSS (--lvl-*).
  return `<header class="profile__head" style="--lvl-c:${lc};--lvl-g1:${g1};--lvl-g2:${g2}">
      <div class="profile__avatar-wrap" style="--wand:${(avR * 0.8 + 8).toFixed(1)}px"><button type="button" class="profile__avatar-btn" data-avatar-edit aria-label="Trocar foto de perfil">${avatarHtml({ level: p.level, size: 84, photoUrl: d.photoUrl, name: displayNameOf(d, user), premiumAvatarId: pavKey(d) })}<span class="profile__avatar-cam" aria-hidden="true">${ICON_CAMERA}</span></button><a class="profile__wand" href="/avatares-premium" data-link aria-label="Avatares animados Premium" title="Avatares animados Premium">${ICON_WAND}</a></div>
      <div class="profile__id"><h1 class="profile__name">${styledNameHtml(displayNameOf(d, user), nameStyle)}${premiumOn ? subscriberBadgeHtml(18) : ''}<button type="button" class="name-style-btn" id="name-style-btn" aria-label="Personalizar nome" title="Personalizar nome">${ICON_PALETTE}</button></h1>
        <p class="profile__user">${d.username ? `<button type="button" class="profile__set-username" data-set-username aria-label="Editar ID de usuário">@${esc(d.username)}</button>` : `<button type="button" class="profile__set-username" data-set-username>Definir ID de usuário</button>`}</p>
        <div class="profile__tags"><p class="lvl${p.level >= 13 ? ' lvl--epic' : ''}">${esc(title)}</p>${petTagHtml({ level: p.level, petId: d.equippedPetId })}</div>${approvalStatus === 'pending' ? '<p><span class="badge badge--warn">Foto aguardando aprovação</span></p>' : ''}</div></header>
    ${premiumSectionHtml(d)}
    <section class="panel xpcard" aria-label="Progresso" style="--lvl-c:${lc};--lvl-g1:${g1};--lvl-g2:${g2}">
      <div class="xpcard__top"><div><span class="xpcard__eyebrow">EXPERIÊNCIA</span><p class="xpcard__xp"><strong>${nf(p.totalXp)}</strong> <span>XP</span></p></div>
        <div class="xpcard__lvl" aria-label="Nível ${p.level}"><small>LVL</small><b>${p.level}</b></div></div>
      <div class="xpcard__row"><span class="xpcard__a">${p.maxed ? 'Nível máximo alcançado' : `${nf(p.xpInLevel)} / ${nf(p.xpForNext)} XP`}</span><span class="xpcard__b">${p.maxed ? 'Seu XP continua acumulando' : `Faltam ${nf(Math.max(0, p.xpForNext - p.xpInLevel))} XP para Nível ${p.level + 1}`}</span></div>
      <div class="xpbar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round((p.maxed ? 1 : p.progress) * 100)}"><span style="width:${((p.maxed ? 1 : p.progress) * 100).toFixed(1)}%"></span></div>
      <div class="xpcard__time">${iconSvg('clock')}<span>Tempo online total:</span><strong>${fmtTime(num(d.totalSecondsOnline))}</strong><em>2 XP/min</em></div></section>
    ${nextLevelPreviewHtml(p)}
    ${petCardHtml(d)}
    <section class="stats" aria-label="Estatísticas">
      ${stat('Artigos<br>Lidos', nf(num(stats.articlesRead)), '#ff6b00', iconSvg('newspaper'))}${stat('Compar-<br>tilhados', nf(num(stats.articlesShared)), '#26c6da', iconSvg('share'))}${stat('Comentá-<br>rios', nf(num(stats.commentsPosted)), '#ba68c8', iconSvg('comment'))}
      ${stat('Sequência<br>Atual', `${nf(num(stats.consecutiveDays ?? d.checkinStreak))}d`, '#ff5722', ICON_FIRE)}${stat('Horas<br>Online', `${nf(Math.floor(num(d.totalSecondsOnline) / 3600))}h`, '#ffca28', iconSvg('clock'))}${stat('XP<br>Total', nf(p.totalXp), '#81c784', iconSvg('bolt'))}</section>
    ${missionsHtml(d)}
    ${emblemsHtml(d)}`;
}

// Diálogo de confirmação (reusa as classes do modal de personalização do
// nome). Devolve true se confirmar. O foco inicial fica no Cancelar:
// confirmar precisa de um clique deliberado.
function confirmDialog({ title, message, confirmLabel, danger = false }) {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'ns-modal-overlay';
    overlay.innerHTML = `<div class="ns-modal" role="alertdialog" aria-modal="true" aria-labelledby="cfm-title">
      <div class="ns-modal-head"><span class="ns-modal-title" id="cfm-title">${esc(title)}</span>
      <button type="button" class="ns-close" aria-label="Fechar" data-cancel>×</button></div>
      <div class="ns-modal-body"><p class="cfm-msg">${esc(message).replace(/\n/g, '<br>')}</p>
      <div class="cfm-actions"><button type="button" class="btn btn--ghost" data-cancel>Cancelar</button>
      <button type="button" class="btn${danger ? ' btn--danger' : ''}" data-confirm>${esc(confirmLabel)}</button></div></div></div>`;
    const close = (v) => { overlay.remove(); document.removeEventListener('keydown', onKey, true); resolve(v); };
    const onKey = (e) => { if (e.key === 'Escape') close(false); };
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay || e.target.closest('[data-cancel]')) close(false);
      else if (e.target.closest('[data-confirm]')) close(true);
    });
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(overlay);
    overlay.querySelector('[data-cancel].btn').focus();
  });
}

async function viewProfile(host, user, initial) {
  const fresh = new URLSearchParams(location.search).get('novo') === '1';
  const needsPw = !F.hasPassword(user);
  host.$app.innerHTML = `<div class="wrap narrow profile">
    ${fresh ? `<div class="alert alert--ok">Conta criada! ${user.emailVerified ? '' : 'Enviamos um e-mail para confirmar seu endereço.'}</div>` : ''}
    <div id="live"></div>
    <section class="panel" id="checkin"><h2 class="panel__h">Check-in diário</h2>
      <p class="muted">Faça check-in todos os dias para ganhar XP e aumentar sua sequência.</p>
      <button class="btn" id="checkin-btn" type="button">Fazer check-in de hoje</button>
      <p class="muted" id="checkin-msg" role="status" aria-live="polite"></p>
      <p class="muted"><a href="/check-in" data-link>Ver calendário, marcos e recompensas →</a></p></section>
    ${user.emailVerified ? '' : `<div class="panel notice" id="verify"><p><strong>Confirme seu e-mail.</strong> Verifique ${esc(user.email || '')} e clique no link que enviamos.</p><button class="btn btn--ghost" id="resend">Reenviar e-mail</button></div>`}
    ${needsPw ? `<section class="panel" id="pwbox"><h2 class="panel__h">Definir senha para usar no app</h2>
      <p class="muted">Você entrou com o Google. O aplicativo usa e-mail e senha: defina uma senha para entrar nele com esta mesma conta.</p>
      ${alertBox()}<form id="pwform" novalidate>${field({ id: 'newpw', label: 'Nova senha', type: 'password', autocomplete: 'new-password', extra: 'required' })}
      ${field({ id: 'newpw2', label: 'Confirmar senha', type: 'password', autocomplete: 'new-password', extra: 'required' })}
      <button class="btn" type="submit">Definir senha</button></form></section>` : ''}
    <section class="panel cta"><h2 class="panel__h">Mesma conta no aplicativo</h2>
      <p>Entre no app Horizonte News com o e-mail <strong>${esc(user.email || '')}</strong>${needsPw ? ' e a senha que você definir acima' : ' e a mesma senha'}. Seu nível, XP e ranking são os mesmos.</p>
      <p><a class="btn" href="${CONFIG.playStoreUrl}" target="_blank" rel="noopener">Baixar o app</a></p></section>
    ${accountActionsHtml()}</div>`;
  const live = document.getElementById('live');
  let rank = null, lastXp = -1, currentD = initial, approvalStatus = null;
  const paint = (d) => { if (d) { currentD = d; live.innerHTML = liveProfileHtml(d, user, rank, approvalStatus); activateAuras(live); paintPetCanvases(live); paintNameCanvases(live); paintPremiumAvatarCanvases(live);
  startPremiumAvatarAnim(); startAvatarPhotoCycles(); } };
  // Selo "aguardando aprovação": lido uma vez por montagem (e de novo após
  // enviar/remover a foto). Leitura permitida ao dono (avatarApprovals).
  const refreshApproval = async () => {
    try {
      const a = await F.getAvatarApproval(user.uid);
      approvalStatus = a?.status === 'pending' ? 'pending' : null;
    } catch { /* mantém o selo como está */ }
    paint(currentD);
  };
  refreshApproval();
  // Botão de paleta + avatar clicável: delegação (o paint recria o HTML a
  // cada atualização ao vivo).
  live.addEventListener('click', (e) => {
    const claimBtn = e.target.closest('.pf-mission__claim');
    if (claimBtn) { handleMissionClaim(claimBtn); return; }
    // Conta existente sem ID (como no app): abre a edição do ID.
    if (e.target.closest('[data-set-username]')) {
      document.getElementById('acc-edit-username')?.click();
      document.getElementById('acc-username-form')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return;
    }
    if (e.target.closest('[data-avatar-edit]')) {
      import('./avatar.js').then((m) => m.openAvatarSheet({
        uid: user.uid, user, getXp: () => currentD,
        onSubmitted: () => { refreshApproval(); refreshHeader(); },
        onRemoved: () => { refreshApproval(); refreshHeader(); },
      })).catch(() => showToast('Não foi possível abrir as opções de foto.'));
      return;
    }
    if (!e.target.closest('#name-style-btn')) return;
    openNameStyleSelector({ displayName: displayNameOf(currentD, user), xp: currentD, uid: user.uid });
  });
  paint(initial);
  const refreshRank = async (d) => {
    if (!d || num(d.totalXp) === lastXp) return; lastXp = num(d.totalXp);
    try { rank = await F.myRankPosition(lastXp); paint(d); } catch { /* sem posição */ }
  };
  refreshRank(initial);
  // Animação de level-up (igual ao app, profile_screen.dart:130-133): o
  // tracker ignora o primeiro snapshot e dispara só quando o nível sobe.
  // O callback só existe nesta tela e morre no cleanup do roteador — uma
  // subida fora do perfil é PERDIDA, sem fila (documentado em level-up.js).
  const levelUp = createLevelUpTracker();
  if (initial) levelUp.check(buildProgress(initial).level);
  try {
    const off = await F.watchXpProfile(user.uid, (d) => {
      if (d && host.current()) {
        const lv = buildProgress(d).level;
        if (levelUp.check(lv)) {
          import('./level-up.js').then((m) => { if (host.current()) m.showLevelUpOverlay(lv); }).catch(() => { /* sem animação */ });
        }
        paint(d); refreshRank(d);
      }
    });
    host.cleanup.push(off);
  } catch { /* sem tempo real */ }
  host.cleanup.push(stopNameCanvases); // para o relógio de partículas/raios ao sair da tela
  // Música ambiente (igual ao app, profile_screen.dart): toca enquanto o
  // perfil está aberto; para ao sair (cleanup) e com a aba oculta.
  import('./sound.js').then((m) => { if (host.current()) host.cleanup.push(m.playSoundTrack('ambient')); }).catch(() => { /* sem som */ });

  // ── Ações de conta (app: _buildAccountActions + settings) ──────────────
  const accMsg = document.getElementById('acc-msg');
  const sayAcc = (text, kind = '') => {
    if (!accMsg) return;
    accMsg.textContent = text || '';
    accMsg.className = `pf-account__msg${kind === 'ok' ? ' is-ok' : kind === 'err' ? ' is-err' : ' muted'}`;
  };

  // Editar nome de exibição.
  const nameForm = document.getElementById('acc-name-form');
  const nameInput = document.getElementById('acc-name');
  document.getElementById('acc-edit-name').addEventListener('click', () => {
    nameInput.value = displayNameOf(currentD, user);
    setErr('acc-name', '');
    nameForm.hidden = false; document.getElementById('acc-username-form').hidden = true;
    nameInput.focus();
  });
  nameForm.querySelector('[data-cancel]').addEventListener('click', () => { nameForm.hidden = true; });
  nameForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = M.validateDisplayName(nameInput.value);
    setErr('acc-name', err); if (err) { nameInput.focus(); return; }
    busy(nameForm, true, 'Salvando…'); sayAcc('');
    try {
      await F.updateDisplayName(user.uid, nameInput.value);
      busy(nameForm, false); nameForm.hidden = true; sayAcc('Nome atualizado!', 'ok');
    } catch (err2) { busy(nameForm, false); sayAcc(M.errorMessage(err2), 'err'); }
  });

  // Editar ID de usuário (com verificação de disponibilidade ao digitar).
  const unameForm = document.getElementById('acc-username-form');
  const unameInput = document.getElementById('acc-username');
  const unameStatus = document.getElementById('acc-username-status');
  document.getElementById('acc-edit-username').addEventListener('click', () => {
    unameInput.value = currentD?.username || '';
    setErr('acc-username', ''); unameStatus.textContent = '';
    unameForm.hidden = false; nameForm.hidden = true; unameInput.focus();
  });
  unameForm.querySelector('[data-cancel]').addEventListener('click', () => { unameForm.hidden = true; });
  let unameTimer = 0, unameSeq = 0;
  unameInput.addEventListener('input', () => {
    clearTimeout(unameTimer); const my = ++unameSeq;
    const v = unameInput.value, err = M.validateUsername(v);
    unameStatus.className = 'field__status'; setErr('acc-username', '');
    if (!v || M.normalizeUsername(v) === M.normalizeUsername(currentD?.username || '')) { unameStatus.textContent = ''; return; }
    if (err) { unameStatus.textContent = err; unameStatus.classList.add('is-bad'); return; }
    unameStatus.textContent = 'Verificando…';
    unameTimer = setTimeout(async () => {
      try {
        const free = await F.usernameAvailable(v);
        if (my !== unameSeq) return;
        unameStatus.textContent = free ? '✓ ID disponível!' : '✗ Este ID já está em uso.';
        unameStatus.classList.add(free ? 'is-ok' : 'is-bad');
      } catch { if (my === unameSeq) unameStatus.textContent = ''; }
    }, 450);
  });
  unameForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = M.validateUsername(unameInput.value);
    setErr('acc-username', err); if (err) { unameInput.focus(); return; }
    if (M.normalizeUsername(unameInput.value) === M.normalizeUsername(currentD?.username || '')) { unameForm.hidden = true; return; }
    busy(unameForm, true, 'Salvando…'); sayAcc('');
    try {
      await F.changeUsername(user.uid, unameInput.value, currentD?.username || '');
      busy(unameForm, false); unameForm.hidden = true; sayAcc('ID atualizado!', 'ok');
    } catch (err2) {
      busy(unameForm, false);
      if (err2?.code === 'username-taken') setErr('acc-username', M.errorMessage(err2));
      else sayAcc(M.errorMessage(err2), 'err');
    }
  });

  // "Mostrar minha idade" — igual ao app (settings): se a conta não tem
  // data de nascimento salva, pede a data antes de ativar (mínimo 16 anos).
  const ageBox = document.getElementById('acc-show-age');
  const birthWrap = document.getElementById('acc-birth');
  const birthInput = document.getElementById('acc-birth-date');
  birthInput.max = maxBirth();
  let birthISO = null; // "AAAA-MM-DD" da data salva, se houver
  const birthToISO = (v) => {
    if (!v) return null;
    const d = typeof v.toDate === 'function' ? v.toDate() : (v instanceof Date ? v : null);
    if (!d || Number.isNaN(d.getTime())) return null;
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  ageBox.disabled = true; // até carregar a data privada
  F.getPrivateProfile(user.uid).then((priv) => {
    birthISO = birthToISO(priv?.birthDate) || birthToISO(currentD?.birthDate);
    ageBox.checked = currentD?.showAge === true;
    ageBox.disabled = false;
  }).catch(() => { ageBox.checked = currentD?.showAge === true; ageBox.disabled = false; });
  ageBox.addEventListener('change', async () => {
    sayAcc('');
    if (ageBox.checked && !birthISO) { ageBox.checked = false; birthWrap.hidden = false; birthInput.focus(); return; }
    ageBox.disabled = true;
    try {
      await F.setShowAge(user.uid, ageBox.checked, ageBox.checked ? birthISO : null);
      sayAcc(ageBox.checked ? 'Sua idade agora aparece no seu perfil.' : 'Sua idade não aparece mais no seu perfil.', 'ok');
    } catch (err) { ageBox.checked = !ageBox.checked; sayAcc(M.errorMessage(err), 'err'); }
    ageBox.disabled = false;
  });
  document.getElementById('acc-birth-save').addEventListener('click', async () => {
    const v = birthInput.value;
    if (!v) { setErr('acc-birth-date', 'Informe sua data de nascimento.'); return; }
    if (!canShowAge(v)) { setErr('acc-birth-date', 'Você precisa ter pelo menos 16 anos para usar este recurso.'); return; }
    setErr('acc-birth-date', '');
    const btn = document.getElementById('acc-birth-save');
    btn.disabled = true; btn.textContent = 'Salvando…';
    try {
      await F.setShowAge(user.uid, true, v);
      birthISO = v; birthWrap.hidden = true; ageBox.checked = true;
      sayAcc('Sua idade agora aparece no seu perfil.', 'ok');
    } catch (err) { sayAcc(M.errorMessage(err), 'err'); }
    btn.disabled = false; btn.textContent = 'Salvar e mostrar idade';
  });

  // Sair da conta — com a confirmação do app (_LogoutDialog).
  document.getElementById('logout').addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'Sair da conta?',
      message: 'Seu progresso e XP estão salvos.\nVocê pode entrar novamente a qualquer momento.',
      confirmLabel: 'Sair',
    });
    if (!ok) return;
    await F.logout(); await refreshHeader(); host.navigate('/');
  });

  // Excluir a conta — com a confirmação do app (settings_screen.dart).
  document.getElementById('acc-delete').addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'Excluir conta permanentemente?',
      message: 'Todos os seus dados serão apagados:\n\n• Perfil e nome de usuário\n• Nível e pontos de XP\n• Favoritos salvos\n• Comentários\n• Histórico de visualizações\n\nEssa ação não pode ser desfeita.',
      confirmLabel: 'Excluir',
      danger: true,
    });
    if (!ok) return;
    const btn = document.getElementById('acc-delete');
    btn.disabled = true; btn.textContent = 'Excluindo…'; sayAcc('');
    try {
      await deleteOwnAccount(user.uid);
      await refreshHeader();
      host.navigate('/');
    } catch (err) {
      btn.disabled = false; btn.textContent = 'Excluir minha conta';
      if (err?.code === 'requires-recent-login') sayAcc('Por segurança, saia e entre novamente antes de excluir sua conta.', 'err');
      else sayAcc('Não foi possível excluir a conta. Tente novamente.', 'err');
    }
  });

  // Check-in do dia: o XP e a sequência atualizam sozinhos via watchXpProfile acima.
  const checkinBtn = document.getElementById('checkin-btn'), checkinMsg = document.getElementById('checkin-msg');
  checkinBtn.addEventListener('click', async () => {
    checkinBtn.disabled = true; checkinBtn.textContent = 'Fazendo check-in…'; checkinMsg.textContent = '';
    const res = await doCheckin();
    if (!res) { checkinMsg.textContent = 'Não foi possível fazer o check-in. Verifique sua conexão e tente novamente.'; checkinBtn.disabled = false; checkinBtn.textContent = 'Fazer check-in de hoje'; return; }
    if (res.ok && res.credited) {
      checkinMsg.textContent = `+${nf(num(res.xp))} XP · sequência de ${num(res.streak)} ${num(res.streak) === 1 ? 'dia' : 'dias'}${res.reward ? ` · Recompensa desbloqueada: ${res.reward.name}` : ''}`;
      checkinBtn.textContent = 'Check-in feito!';
    } else if (res.reason === 'already_done') {
      checkinMsg.textContent = 'Check-in de hoje já feito.';
      checkinBtn.textContent = 'Check-in feito!';
    } else if (res.reason === 'clock_invalid') {
      checkinMsg.textContent = 'Não foi possível validar a data. Verifique o relógio do aparelho e tente novamente.';
      checkinBtn.disabled = false; checkinBtn.textContent = 'Fazer check-in de hoje';
    } else {
      checkinMsg.textContent = 'Não foi possível fazer o check-in. Tente novamente.';
      checkinBtn.disabled = false; checkinBtn.textContent = 'Fazer check-in de hoje';
    }
  });
  document.getElementById('resend')?.addEventListener('click', async (e) => {
    e.target.disabled = true;
    try { await F.resendVerification(); e.target.textContent = 'E-mail enviado!'; } catch (err) { e.target.disabled = false; alert(M.errorMessage(err)); }
  });
  if (needsPw) {
    bindPasswordToggles(host.$app);
    // Veio do login com Google sem senha na conta: leva direto ao quadro
    // "Definir senha" (o app só entra com e-mail e senha).
    if (new URLSearchParams(location.search).get('senha') === '1') {
      const box = document.getElementById('pwbox');
      try { box?.scrollIntoView({ block: 'center' }); } catch { /* ignora */ }
      document.getElementById('newpw')?.focus({ preventScroll: true });
    }
    const f = document.getElementById('pwform');
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const e1 = M.validatePassword(f.newpw.value), e2 = M.validateConfirm(f.newpw.value, f.newpw2.value);
      setErr('newpw', e1); setErr('newpw2', e2); if (e1 || e2) return;
      busy(f, true, 'Salvando…');
      try { await F.setAccountPassword(f.newpw.value); document.getElementById('pwbox').innerHTML = '<div class="alert alert--ok">Senha definida! Agora você também pode entrar no app com e-mail e senha.</div>'; }
      catch (err) { showMsg('err', M.errorMessage(err)); busy(f, false); }
    });
  }
}

// ── Ranking ─────────────────────────────────────────────────────────────────
// Espelha lib/screens/ranking_screen.dart: pódio Top 3 (coroa no 1º, medalhas
// ouro/prata/bronze), lista a partir do 4º com PetInline + nome estilizado +
// selo de assinante, barra fixa "SUA POSIÇÃO" e partículas de fundo.
// meUid = null no Top 10 público (sem destaque de "você").
// Linhas do ranking (mesma marcação para o Top 10 público e o Top 100 logado).
// startRank = posição da primeira linha da lista (4, quando há pódio acima).
function rankingRows(list, meUid, startRank = 1) {
  return list.map((u, i) => {
    const level = clampLevel(u.level ?? levelFromXp(num(u.totalXp)));
    const name = displayNameOf(u, null);
    const isMe = !!meUid && u.uid === meUid;
    const badge = activePremiumTier(u) !== 'none' ? subscriberBadgeHtml(13) : '';
    return `<li class="rankrow${isMe ? ' is-me' : ''}" style="animation-delay:${Math.min(i * 40, 500)}ms">
      <span class="rankrow__pos">${startRank + i}</span>${avatarHtml({ level, size: 40, photoUrl: u.photoUrl, name, premiumAvatarId: pavKey(u) })}
      <span class="rankrow__who">
        <span class="rankrow__name">${styledNameHtml(name, parseNameStyle(u.nameStyle, u))}${badge}${isMe ? '<span class="rankrow__you">VOCÊ</span>' : ''}</span>
        <span class="rankrow__sub">${petInlineHtml({ level, petId: u.equippedPetId })}<small>${u.username ? `@${esc(u.username)} · ` : ''}Nível ${level} · ${esc(levelTitle(level))}</small></span>
      </span>
      <span class="rankrow__xp">${nf(num(u.totalXp))}<small>XP</small></span></li>`;
  }).join('');
}

const CROWN_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 8.5 6.5 11 9 5.5 12 10l3-4.5L17.5 11 21 8.5 19 17H5L3 8.5Z"/></svg>';
const TROPHY_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M8 4h8v5a4 4 0 0 1-8 0V4z"/><path fill="currentColor" d="M8 5H4.5a3.5 3.5 0 0 0 3.6 4.4M16 5h3.5a3.5 3.5 0 0 1-3.6 4.4M12 13v3M8.5 20h7M10 16h4"/></svg>';
const REFRESH_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M17.65 6.35C16.2 4.9 14.21 4 12 4c-4.42 0-7.99 3.58-7.99 8s3.57 8 7.99 8c3.73 0 6.84-2.55 7.73-6h-2.08c-.82 2.33-3.04 4-5.65 4-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z"/></svg>';

// Cabeçalho do ranking: troféu com brilho pulsante + título em gradiente +
// botão de atualizar (o app recarrega com pull-to-refresh ou com o botão).
const rankHeadHtml = `<div class="rank-head"><h1 class="rank-head__title"><span class="rank-head__trophy" aria-hidden="true">${TROPHY_SVG}</span><span class="hn-grad-text">RANKING</span></h1><button type="button" class="rank-head__refresh" data-rank-refresh aria-label="Atualizar ranking" title="Atualizar ranking">${REFRESH_SVG}</button></div>`;

// Um lugar do pódio (ordem visual: 2º, 1º, 3º). A entrada é escalonada
// (150 + posição × 120 ms), como o _PodiumSpot do app.
function podiumSpot(user, rank, meUid) {
  if (!user) return '<div class="podium__spot podium__spot--empty" aria-hidden="true"></div>';
  const level = clampLevel(user.level ?? levelFromXp(num(user.totalXp)));
  const name = displayNameOf(user, null);
  const isMe = !!meUid && user.uid === meUid;
  const medal = MEDAL_COLORS[rank - 1];
  const size = PODIUM_AVATAR_SIZES[rank - 1];
  const height = PODIUM_HEIGHTS[rank - 1];
  const badge = activePremiumTier(user) !== 'none' ? subscriberBadgeHtml(12) : '';
  return `<div class="podium__spot${isMe ? ' is-me' : ''}${rank === 1 ? ' is-champion' : ''}" style="--medal:${medal};animation-delay:${150 + rank * 120}ms">
    ${rank === 1 ? `<span class="podium__crown" aria-hidden="true">${CROWN_SVG}</span>` : ''}
    <span class="podium__avatar">${avatarHtml({ level, size, photoUrl: user.photoUrl, name, premiumAvatarId: pavKey(user) })}<span class="podium__rankpill">#${rank}</span></span>
    <span class="podium__name">${styledNameHtml(name, parseNameStyle(user.nameStyle, user))}${badge}</span>
    <span class="podium__xp">${nf(num(user.totalXp))} XP</span>
    ${petTagHtml({ level, petId: user.equippedPetId })}
    <span class="podium__base" style="height:${height}px" aria-hidden="true">${rank}º</span>
  </div>`;
}

function podiumHtml(model, meUid) {
  const { first, second, third } = model;
  if (!first) return '';
  return `<div class="podium">${podiumSpot(second, 2, meUid)}${podiumSpot(first, 1, meUid)}${podiumSpot(third, 3, meUid)}</div>`;
}

// "CLASSIFICAÇÃO GERAL" + "Top N", como o _buildListHeader do app.
const listHeadHtml = (total) => `<div class="rank-listhead"><span class="rank-listhead__bar" aria-hidden="true"></span><h2>CLASSIFICAÇÃO GERAL</h2><span class="rank-listhead__total">Top ${total}</span></div>`;

// Barra fixa "SUA POSIÇÃO" do app (só a partir do 4º lugar; ver myPositionModel).
function myPositionHtml(mine) {
  if (!mine) return '';
  const { user, rank } = mine;
  const level = clampLevel(user.level ?? levelFromXp(num(user.totalXp)));
  const name = displayNameOf(user, null);
  const badge = activePremiumTier(user) !== 'none' ? subscriberBadgeHtml(13) : '';
  return `<div class="mypos" role="status">
    <span class="mypos__rank">${rank}º</span>
    ${avatarHtml({ level, size: 36, photoUrl: user.photoUrl, name, premiumAvatarId: pavKey(user) })}
    <span class="mypos__who"><small>SUA POSIÇÃO</small><span class="mypos__name">${styledNameHtml(name, parseNameStyle(user.nameStyle, user))}${badge}</span></span>
    <span class="mypos__xp">${nf(num(user.totalXp))} XP</span>
  </div>`;
}

async function viewRanking(host, user, myXp, { refresh = false } = {}) {
  const { $app } = host;
  // Cada render troca o innerHTML (e o canvas de partículas junto): o helper
  // para a animação anterior e liga a nova. As paradas acumuladas no cleanup
  // são idempotentes (o canvas antigo já foi descartado).
  let stopParticles = () => {};
  const mount = (html) => {
    stopParticles();
    $app.innerHTML = html;
    stopParticles = startRankingParticles($app.querySelector('.rank-particles'));
    host.cleanup.push(stopParticles);
  };
  mount(`<div class="wrap narrow rank-wrap"><canvas class="rank-particles" aria-hidden="true"></canvas><div class="rank-body">${rankHeadHtml}<div class="skel skel--row"></div><div class="skel skel--row"></div><div class="skel skel--row"></div></div></div>`);
  // Atualizar (botão do cabeçalho): recarrega a lista sem sair da tela.
  const onRankClick = (e) => { if (e.target.closest('[data-rank-refresh]')) viewRanking(host, user, myXp, { refresh: true }); };
  if ($app.__rankClick) $app.removeEventListener('click', $app.__rankClick);
  $app.addEventListener('click', onRankClick);
  $app.__rankClick = onRankClick;
  host.cleanup.push(() => { $app.removeEventListener('click', onRankClick); if ($app.__rankClick === onRankClick) delete $app.__rankClick; });
  host.cleanup.push(stopNameCanvases); // para o relógio de partículas/raios dos nomes ao sair da tela
  // Música do ranking (igual ao app, ranking_screen.dart): toca enquanto o
  // ranking está aberto; para ao sair (cleanup) e com a aba oculta. O
  // refresh re-monta a tela sem passar pelo cleanup — o playSoundTrack
  // compartilhado para a faixa anterior antes de tocar a nova.
  import('./sound.js').then((m) => { if (host.current()) host.cleanup.push(m.playSoundTrack('ranking')); }).catch(() => { /* sem som */ });
  if (!user) {
    // Top 10 público, sem login (via Worker — users_xp exige autenticação).
    let list;
    try { list = await fetchPublicRanking({ force: refresh }); } catch { list = null; }
    if (!host.current()) return;
    if (!list) {
      mount(`<div class="wrap narrow rank-wrap"><canvas class="rank-particles" aria-hidden="true"></canvas><div class="rank-body">${rankHeadHtml}<div class="empty"><h2>Não foi possível carregar o ranking</h2><button class="btn" data-retry>Tentar novamente</button><div class="empty__actions"><a class="btn btn--ghost" href="/entrar?next=/ranking" data-link>Entrar</a></div></div></div></div>`);
      return;
    }
    if (!list.length) { mount(`<div class="wrap narrow rank-wrap"><canvas class="rank-particles" aria-hidden="true"></canvas><div class="rank-body">${rankHeadHtml}<div class="empty"><h2>O ranking ainda está vazio</h2></div></div></div>`); return; }
    const model = podiumModel(list);
    mount(`<div class="wrap narrow rank-wrap"><canvas class="rank-particles" aria-hidden="true"></canvas><div class="rank-body">${rankHeadHtml}
      <p class="muted">Top 10 — o mesmo ranking do aplicativo. Entre para ver o ranking completo e a sua posição.</p>
      ${podiumHtml(model, null)}
      ${listHeadHtml(list.length)}
      <ol class="rank-table">${rankingRows(model.rest, null, 4)}</ol>
      <div class="empty__actions"><a class="btn" href="/entrar?next=/ranking" data-link>Entrar</a><a class="btn btn--ghost" href="/cadastro" data-link>Criar conta</a></div></div></div>`);
    activateAuras($app);
    paintPetCanvases($app);
    paintNameCanvases($app);
    paintPremiumAvatarCanvases($app);
  startPremiumAvatarAnim();
  startAvatarPhotoCycles();
    return;
  }
  let list;
  try { list = await F.loadRanking(); } catch { if (host.current()) mount(`<div class="wrap narrow rank-wrap"><canvas class="rank-particles" aria-hidden="true"></canvas><div class="rank-body">${rankHeadHtml}<div class="empty"><h2>Não foi possível carregar o ranking</h2><button class="btn" data-retry>Tentar novamente</button></div></div></div>`); return; }
  if (!host.current()) return;
  if (!list.length) { mount(`<div class="wrap narrow rank-wrap"><canvas class="rank-particles" aria-hidden="true"></canvas><div class="rank-body">${rankHeadHtml}<div class="empty"><h2>O ranking ainda está vazio</h2></div></div></div>`); return; }
  const model = podiumModel(list);
  const mine = myPositionModel(list, user.uid);
  mount(`<div class="wrap narrow rank-wrap"><canvas class="rank-particles" aria-hidden="true"></canvas><div class="rank-body">${rankHeadHtml}
    <p class="muted">Top 100 — o mesmo ranking do aplicativo.${mine ? ` Você está em <strong>#${mine.rank}</strong>.` : ''}</p>
    ${podiumHtml(model, user.uid)}
    ${listHeadHtml(list.length)}
    <ol class="rank-table${mine ? ' rank-table--spaced' : ''}">${rankingRows(model.rest, user.uid, 4)}</ol>
    ${myPositionHtml(mine)}</div></div>`);
  activateAuras($app);
  paintPetCanvases($app);
  paintNameCanvases($app);
  paintPremiumAvatarCanvases($app);
  startPremiumAvatarAnim();
  startAvatarPhotoCycles();
}