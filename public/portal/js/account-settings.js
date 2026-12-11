// Ações de conta do portal — vivem nas CONFIGURAÇÕES (/configuracoes), não no
// perfil (como no app: o perfil só tem "Configurações" e "Sair da conta").
// Aqui ficam: editar nome, editar ID, mostrar idade, confirmação de e-mail,
// check-in diário e excluir a conta. O HTML sai de `accountSectionsHtml` /
// `accountDeleteRowHtml` (usados por settings.js) e a fiação dos eventos de
// `bindAccountSettings`, que devolve o cleanup.
import * as M from './user-model.js';
import * as F from './firebase.js';
import { esc } from './render.js';
import { canShowAge } from './profile-sections.js';
import { deleteOwnAccount } from './account-delete.js';
import { doCheckin } from './xp.js';
import { confirmDialog } from './confirm-dialog.js';

const nf = (n) => new Intl.NumberFormat('pt-BR').format(Number(n) || 0);
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const maxBirth = () => { const d = new Date(); d.setFullYear(d.getFullYear() - M.MIN_AGE); return d.toISOString().slice(0, 10); };
const displayNameOf = (d, user) => (d?.displayName || '').trim() || (d?.username || '').trim() || user?.displayName || '';

const IC = {
  user: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 12a5 5 0 1 0-5-5 5 5 0 0 0 5 5Zm0 2c-3.3 0-8 1.7-8 5v1h16v-1c0-3.3-4.7-5-8-5Z"/></svg>',
  id: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2Zm-1 14.5v-1.2h2v1.2Zm1-3.2a3.5 3.5 0 1 1 1.8-6.6 3.5 3.5 0 0 1-1.8 6.6Z"/></svg>',
  age: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6a2 2 0 1 0 2 2 2 2 0 0 0-2-2Zm0-4a8 8 0 0 0-8 8 8 8 0 0 0 8 8 8 8 0 0 0 8-8 8 8 0 0 0-8-8Zm0 14a6 6 0 1 1 6-6 6 6 0 0 1-6 6Z"/></svg>',
  mail: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h18a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm9 7.2L4.6 7H4v.6l8 5.6 8-5.6V7h-.6Z"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 4h-1V2h-2v2H8V2H6v2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2Zm0 16H5V9h14Zm-8.2-3.6-2.5-2.5 1.4-1.4 1.1 1.1 3-3 1.4 1.4Z"/></svg>',
  trash: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 7h12l-1 13H7Zm3-4h6l1 2h4v2H4V5h4Zm-2 6h2v8H7Zm4 0h2v8h-2Zm4 0h2v8h-2Z"/></svg>',
};

const field = ({ id, label, type = 'text', autocomplete = '', extra = '', hint = '' }) => `<div class="field"><label for="${id}">${label}</label>
  <input id="${id}" name="${id}" type="${type}" autocomplete="${autocomplete}" ${extra} aria-describedby="err-${id}${hint ? ` hint-${id}` : ''}">
  ${hint ? `<p class="field__hint" id="hint-${id}">${hint}</p>` : ''}<p class="field__err" id="err-${id}" role="alert" hidden></p></div>`;

const navRow = ({ id, icon, title, sub }) => `<button type="button" class="stg__row" id="${id}"><span class="stg__ic" aria-hidden="true">${icon}</span>`
  + `<span class="stg__txt"><strong>${esc(title)}</strong><small>${esc(sub)}</small></span><span class="stg__chev" aria-hidden="true">›</span></button>`;

/** Seções CONTA, E-MAIL (só se ainda não confirmado) e CHECK-IN DIÁRIO. */
export function accountSectionsHtml({ user } = {}) {
  const verified = !!user?.emailVerified;
  return `<section class="stg__sec" aria-label="Conta" id="stg-account"><h2>CONTA</h2>
      ${navRow({ id: 'acc-edit-name', icon: IC.user, title: 'Editar nome', sub: 'Nome de exibição' })}
      <form id="acc-name-form" class="pf-account__form" hidden novalidate>
        ${field({ id: 'acc-name', label: 'Nome de exibição', autocomplete: 'name', extra: 'maxlength="40" required' })}
        <div class="pf-account__form-actions"><button class="btn" type="submit">Salvar nome</button>
        <button class="btn btn--ghost" type="button" data-cancel>Cancelar</button></div>
      </form>
      ${navRow({ id: 'acc-edit-username', icon: IC.id, title: 'Editar ID', sub: 'Seu @ de usuário' })}
      <form id="acc-username-form" class="pf-account__form" hidden novalidate>
        ${field({ id: 'acc-username', label: 'ID de usuário', autocomplete: 'username', extra: 'maxlength="20" autocapitalize="off" spellcheck="false" required', hint: '3 a 20 caracteres: letras minúsculas, números e _.' })}
        <p class="field__status" id="acc-username-status" aria-live="polite"></p>
        <div class="pf-account__form-actions"><button class="btn" type="submit">Salvar ID</button>
        <button class="btn btn--ghost" type="button" data-cancel>Cancelar</button></div>
      </form>
      <div class="stg__row"><span class="stg__ic" aria-hidden="true">${IC.age}</span>
        <span class="stg__txt"><strong>Mostrar minha idade</strong><small>Exibe sua idade no seu perfil público</small></span>
        <input type="checkbox" class="stg__switch" id="acc-show-age" role="switch" aria-label="Mostrar minha idade" disabled></div>
      <div class="pf-account__birth" id="acc-birth" hidden>
        <div class="field"><label for="acc-birth-date">Data de nascimento</label>
          <input id="acc-birth-date" name="acc-birth-date" type="date">
          <p class="field__err" id="err-acc-birth-date" role="alert" hidden></p></div>
        <button class="btn" id="acc-birth-save" type="button">Salvar e mostrar idade</button>
      </div>
      <p class="pf-account__msg muted" id="acc-msg" role="status" aria-live="polite"></p>
    </section>
    ${verified ? '' : `<section class="stg__sec" aria-label="E-mail" id="verify"><h2>E-MAIL</h2>
      <div class="stg__row"><span class="stg__ic" aria-hidden="true">${IC.mail}</span>
        <span class="stg__txt"><strong>Confirme seu e-mail</strong><small>Verifique ${esc(user?.email || '')} e clique no link que enviamos.</small></span>
        <button type="button" class="btn btn--ghost" id="resend">Reenviar e-mail</button></div>
    </section>`}
    <section class="stg__sec" aria-label="Check-in diário" id="checkin"><h2>CHECK-IN DIÁRIO</h2>
      <div class="stg__row"><span class="stg__ic" aria-hidden="true">${IC.check}</span>
        <span class="stg__txt"><strong>Check-in de hoje</strong><small>Faça check-in todos os dias para ganhar XP e aumentar sua sequência.</small></span>
        <button class="btn" id="checkin-btn" type="button">Fazer check-in</button></div>
      <p class="stg__msg" id="checkin-msg" role="status" aria-live="polite"></p>
      <a class="stg__row" href="/check-in" data-link><span class="stg__ic" aria-hidden="true">${IC.check}</span>
        <span class="stg__txt"><strong>Calendário, marcos e recompensas</strong><small>Veja sua sequência completa</small></span><span class="stg__chev" aria-hidden="true">›</span></a>
    </section>`;
}

/** Linha "Excluir minha conta" (botão; a confirmação e a exclusão são ligadas
 *  por bindAccountSettings). */
export function accountDeleteRowHtml() {
  return `<button type="button" class="stg__row stg__danger" id="acc-delete"><span class="stg__ic" aria-hidden="true">${IC.trash}</span>
    <span class="stg__txt"><strong>Excluir minha conta</strong><small>Apaga todos os dados permanentemente</small></span></button>`;
}

/** Liga os eventos das ações de conta dentro de `root`. `getXp()` devolve o
 *  documento users_xp (pode chegar depois). Devolve o cleanup. */
export function bindAccountSettings({ root, user, getXp = () => null, setXpPatch = () => {}, navigate, current = () => true, refreshHeader = async () => {} }) {
  const $ = (id) => root.querySelector(`#${id}`);
  let dead = false;
  const timers = [];

  const accMsg = $('acc-msg');
  const sayAcc = (text, kind = '') => {
    if (!accMsg) return;
    accMsg.textContent = text || '';
    accMsg.className = `pf-account__msg${kind === 'ok' ? ' is-ok' : kind === 'err' ? ' is-err' : ' muted'}`;
  };
  const setErr = (id, text) => {
    const err = $(`err-${id}`), input = $(id);
    if (!err) return;
    err.textContent = text || ''; err.hidden = !text;
    input?.setAttribute('aria-invalid', text ? 'true' : 'false');
  };
  const busy = (form, on, label) => {
    const btn = form.querySelector('button[type="submit"]'); if (!btn) return;
    if (on) { btn.dataset.label = btn.textContent; btn.textContent = label; } else if (btn.dataset.label) btn.textContent = btn.dataset.label;
    form.querySelectorAll('button, input').forEach((el) => { el.disabled = on; });
  };

  // ── Editar nome de exibição ───────────────────────────────────────────
  const nameForm = $('acc-name-form'), nameInput = $('acc-name');
  $('acc-edit-name')?.addEventListener('click', () => {
    nameInput.value = displayNameOf(getXp(), user);
    setErr('acc-name', '');
    nameForm.hidden = false; $('acc-username-form').hidden = true;
    nameInput.focus();
  });
  nameForm?.querySelector('[data-cancel]')?.addEventListener('click', () => { nameForm.hidden = true; });
  nameForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = M.validateDisplayName(nameInput.value);
    setErr('acc-name', err); if (err) { nameInput.focus(); return; }
    busy(nameForm, true, 'Salvando…'); sayAcc('');
    try {
      await F.updateDisplayName(user.uid, nameInput.value);
      setXpPatch({ displayName: nameInput.value.trim() });
      busy(nameForm, false); nameForm.hidden = true; sayAcc('Nome atualizado!', 'ok');
    } catch (err2) { busy(nameForm, false); sayAcc(M.errorMessage(err2), 'err'); }
  });

  // ── Editar ID de usuário (com verificação de disponibilidade ao digitar) ──
  const unameForm = $('acc-username-form'), unameInput = $('acc-username'), unameStatus = $('acc-username-status');
  $('acc-edit-username')?.addEventListener('click', () => {
    unameInput.value = getXp()?.username || '';
    setErr('acc-username', ''); unameStatus.textContent = '';
    unameForm.hidden = false; nameForm.hidden = true; unameInput.focus();
  });
  unameForm?.querySelector('[data-cancel]')?.addEventListener('click', () => { unameForm.hidden = true; });
  let unameTimer = 0, unameSeq = 0;
  unameInput?.addEventListener('input', () => {
    clearTimeout(unameTimer); const my = ++unameSeq;
    const v = unameInput.value, err = M.validateUsername(v);
    unameStatus.className = 'field__status'; setErr('acc-username', '');
    if (!v || M.normalizeUsername(v) === M.normalizeUsername(getXp()?.username || '')) { unameStatus.textContent = ''; return; }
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
  timers.push(() => clearTimeout(unameTimer));
  unameForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = M.validateUsername(unameInput.value);
    setErr('acc-username', err); if (err) { unameInput.focus(); return; }
    if (M.normalizeUsername(unameInput.value) === M.normalizeUsername(getXp()?.username || '')) { unameForm.hidden = true; return; }
    busy(unameForm, true, 'Salvando…'); sayAcc('');
    try {
      await F.changeUsername(user.uid, unameInput.value, getXp()?.username || '');
      setXpPatch({ username: M.normalizeUsername(unameInput.value) });
      busy(unameForm, false); unameForm.hidden = true; sayAcc('ID atualizado!', 'ok');
    } catch (err2) {
      busy(unameForm, false);
      if (err2?.code === 'username-taken') setErr('acc-username', M.errorMessage(err2));
      else sayAcc(M.errorMessage(err2), 'err');
    }
  });

  // ── Mostrar minha idade — se a conta não tem data de nascimento salva,
  // pede a data antes de ativar (mínimo 16 anos), igual ao app. ──────────
  const ageBox = $('acc-show-age'), birthWrap = $('acc-birth'), birthInput = $('acc-birth-date');
  let birthISO = null;
  const birthToISO = (v) => {
    if (!v) return null;
    const d = typeof v.toDate === 'function' ? v.toDate() : (v instanceof Date ? v : null);
    if (!d || Number.isNaN(d.getTime())) return null;
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  if (birthInput) birthInput.max = maxBirth();
  if (ageBox) {
    ageBox.disabled = true; // até carregar a data privada
    F.getPrivateProfile(user.uid).then((priv) => {
      if (dead) return;
      birthISO = birthToISO(priv?.birthDate) || birthToISO(getXp()?.birthDate);
      ageBox.checked = getXp()?.showAge === true;
      ageBox.disabled = false;
    }).catch(() => { if (dead) return; ageBox.checked = getXp()?.showAge === true; ageBox.disabled = false; });
    ageBox.addEventListener('change', async () => {
      sayAcc('');
      if (ageBox.checked && !birthISO) { ageBox.checked = false; birthWrap.hidden = false; birthInput.focus(); return; }
      ageBox.disabled = true;
      try {
        await F.setShowAge(user.uid, ageBox.checked, ageBox.checked ? birthISO : null);
        setXpPatch({ showAge: ageBox.checked });
        sayAcc(ageBox.checked ? 'Sua idade agora aparece no seu perfil.' : 'Sua idade não aparece mais no seu perfil.', 'ok');
      } catch (err) { ageBox.checked = !ageBox.checked; sayAcc(M.errorMessage(err), 'err'); }
      ageBox.disabled = false;
    });
  }
  $('acc-birth-save')?.addEventListener('click', async () => {
    const v = birthInput.value;
    if (!v) { setErr('acc-birth-date', 'Informe sua data de nascimento.'); return; }
    if (!canShowAge(v)) { setErr('acc-birth-date', 'Você precisa ter pelo menos 16 anos para usar este recurso.'); return; }
    setErr('acc-birth-date', '');
    const btn = $('acc-birth-save');
    btn.disabled = true; btn.textContent = 'Salvando…';
    try {
      await F.setShowAge(user.uid, true, v);
      birthISO = v; birthWrap.hidden = true; ageBox.checked = true;
      setXpPatch({ showAge: true });
      sayAcc('Sua idade agora aparece no seu perfil.', 'ok');
    } catch (err) { sayAcc(M.errorMessage(err), 'err'); }
    btn.disabled = false; btn.textContent = 'Salvar e mostrar idade';
  });

  // ── Excluir a conta — com a confirmação do app (settings_screen.dart) ───
  $('acc-delete')?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'Excluir conta permanentemente?',
      message: 'Todos os seus dados serão apagados:\n\n• Perfil e nome de usuário\n• Nível e pontos de XP\n• Favoritos salvos\n• Comentários\n• Histórico de visualizações\n\nEssa ação não pode ser desfeita.',
      confirmLabel: 'Excluir',
      danger: true,
    });
    if (!ok || dead) return;
    const btn = $('acc-delete');
    btn.disabled = true; sayAcc('');
    const label = btn.querySelector('strong'); if (label) label.textContent = 'Excluindo…';
    try {
      await deleteOwnAccount(user.uid);
      await refreshHeader();
      navigate('/');
    } catch (err) {
      btn.disabled = false; if (label) label.textContent = 'Excluir minha conta';
      if (err?.code === 'requires-recent-login') sayAcc('Por segurança, saia e entre novamente antes de excluir sua conta.', 'err');
      else sayAcc('Não foi possível excluir a conta. Tente novamente.', 'err');
    }
  });

  // ── Check-in do dia ───────────────────────────────────────────────────
  const checkinBtn = $('checkin-btn'), checkinMsg = $('checkin-msg');
  const sayCheckin = (text) => { if (checkinMsg) checkinMsg.textContent = text || ''; };
  const idleLabel = 'Fazer check-in';
  checkinBtn?.addEventListener('click', async () => {
    checkinBtn.disabled = true; checkinBtn.textContent = 'Fazendo check-in…'; sayCheckin('');
    const res = await doCheckin();
    if (dead) return;
    if (!res) { sayCheckin('Não foi possível fazer o check-in. Verifique sua conexão e tente novamente.'); checkinBtn.disabled = false; checkinBtn.textContent = idleLabel; return; }
    if (res.ok && res.credited) {
      sayCheckin(`+${nf(num(res.xp))} XP · sequência de ${num(res.streak)} ${num(res.streak) === 1 ? 'dia' : 'dias'}${res.reward ? ` · Recompensa desbloqueada: ${res.reward.name}` : ''}`);
      checkinBtn.textContent = 'Check-in feito!';
    } else if (res.reason === 'already_done') {
      sayCheckin('Check-in de hoje já feito.');
      checkinBtn.textContent = 'Check-in feito!';
    } else if (res.reason === 'clock_invalid') {
      sayCheckin('Não foi possível validar a data. Verifique o relógio do aparelho e tente novamente.');
      checkinBtn.disabled = false; checkinBtn.textContent = idleLabel;
    } else {
      sayCheckin('Não foi possível fazer o check-in. Tente novamente.');
      checkinBtn.disabled = false; checkinBtn.textContent = idleLabel;
    }
  });

  // ── Reenviar e-mail de confirmação ────────────────────────────────────
  $('resend')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try { await F.resendVerification(); btn.textContent = 'E-mail enviado!'; }
    catch (err) { btn.disabled = false; sayAcc(M.errorMessage(err), 'err'); }
  });

  return () => { dead = true; timers.forEach((f) => f()); };
}