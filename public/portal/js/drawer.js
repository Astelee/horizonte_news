// Drawer do portal no visual do app: versão logada com selos de nível/sequência.
// Módulo próprio (não toca em app.js nem auth-ui.js). Auto-inicializa e nunca
// quebra a página: qualquer falha (SDK indisponível, sem localStorage, sem
// perfil) mantém o drawer deslogado, que já existe no HTML.
import { buildDrawerModel } from './drawer-model.js';

const drawer = document.getElementById('drawer');
const guest = document.getElementById('drawer-guest');
const userView = document.getElementById('drawer-user');

let state = { user: null, xp: null, supportUnread: 0 };
let unwatch = null;
let unwatchSupport = null;

function paint() {
  if (!drawer || !guest || !userView) return;
  const model = buildDrawerModel({ user: state.user, xp: state.xp, path: location.pathname, supportUnread: state.supportUnread });
  guest.hidden = model.loggedIn;
  userView.hidden = !model.loggedIn;
  if (!model.loggedIn) {
    // Deslogado: só Início e Entrar / Registro; destaca o item da página atual.
    const p = location.pathname.replace(/\/+$/, '') || '/';
    const guestActive = p === '/' ? 'inicio' : (p === '/entrar' || p === '/cadastro') ? 'entrar' : null;
    guest.querySelectorAll('[data-drawer-item]').forEach((a) => {
      const on = a.dataset.drawerItem === guestActive;
      a.classList.toggle('is-active', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    return;
  }
  // Selos: atualizam sozinhos quando o perfil XP muda (watchXpProfile).
  const levelEl = userView.querySelector('[data-badge="level"]');
  if (levelEl) { levelEl.textContent = model.levelBadge || ''; levelEl.hidden = !model.levelBadge; }
  const streakEl = userView.querySelector('[data-badge="streak"]');
  if (streakEl) { streakEl.textContent = model.streakBadge || ''; streakEl.hidden = !model.streakBadge; }
  // Selo do atendimento: mensagens não lidas do suporte (99+, some em 0).
  const supportEl = userView.querySelector('[data-badge="support"]');
  if (supportEl) { supportEl.textContent = model.supportBadge || ''; supportEl.hidden = !model.supportBadge; }
  // Item ativo conforme o caminho atual.
  userView.querySelectorAll('[data-drawer-item]').forEach((a) => {
    const on = a.dataset.drawerItem === model.activeId;
    a.classList.toggle('is-active', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
}

function stopWatch() {
  if (unwatch) { try { unwatch(); } catch { /* ignora */ } unwatch = null; }
  if (unwatchSupport) { try { unwatchSupport(); } catch { /* ignora */ } unwatchSupport = null; }
  state.supportUnread = 0;
}

async function boot() {
  if (!drawer || !guest || !userView) return;
  document.querySelectorAll('#drawer [data-drawer-year]').forEach((el) => { el.textContent = String(new Date().getFullYear()); });
  let F;
  try { F = await import('./firebase.js'); } catch { return; } // sem Firebase: drawer deslogado
  // A escuta de login NÃO depende de indício de sessão: a página pode abrir
  // deslogada e o usuário entrar nela (popup do Google, sem recarregar) —
  // nesse caso o drawer precisa trocar para a versão logada na hora.
  // Só o perfil XP continua carregado sob demanda, quando há usuário.
  try {
    await F.onUserChange(async (u) => {
      state.user = u || null;
      state.xp = null;
      stopWatch();
      if (!u) { paint(); return; }
      try { state.xp = await F.getXpProfile(u.uid); } catch { state.xp = null; }
      paint();
      try { // Missões concluídas são resgatadas sozinhas (como no app).
        const M = await import('./missions-auto.js').catch(() => null);
        unwatch = await F.watchXpProfile(u.uid, (d) => { state.xp = d; paint(); if (d) M?.autoClaimMissions(d, u.uid); }); } catch { /* sem tempo real */ }
      // Selo do atendimento: mesmas não-lidas do sino.
      try {
        const N = await import('./notifications.js');
        unwatchSupport = N.watchSupportUnread(u.uid, (n) => { state.supportUnread = n; paint(); });
      } catch { /* sem selo */ }
    });
  } catch { /* SDK indisponível: mantém o drawer deslogado */ }
}

// A navegação do portal usa pushState (sem evento próprio): reavalia o item
// ativo ao voltar/avançar, ao clicar num link interno e ao abrir o drawer.
addEventListener('popstate', paint);
document.addEventListener('click', (e) => {
  if (e.target.closest('a[data-link]') || e.target.closest('#burger')) setTimeout(paint, 0);
});

paint();
boot();