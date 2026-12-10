// Configurações do portal — espelha lib/screens/settings_screen.dart.
// O portal TEM push web (OneSignal Web, onesignal-web.js): o interruptor
// "Notificações neste navegador" reflete permissão + optedIn do SDK —
// desligar faz optOut() de verdade (diferente do app, onde desligar não
// faz opt-out). As prefs reais (economia de dados e reprodução automática)
// vivem no localStorage e são lidas pelo render na integração; o histórico
// de leitura não existe nem no app e não há tela dele aqui (as estatísticas
// já vivem no perfil).
import { CONFIG } from './config.js';
import * as F from './firebase.js';
import { esc } from './render.js';
import { soundEnabled, setSoundEnabled } from './sound.js';

export const SETTINGS_VERSION = '1.0.1';

const DATA_SAVER_KEY = 'hn:data_saver';
const AUTOPLAY_KEY = 'hn:autoplay';
const AUTOPLAY_VALUES = ['always', 'wifi', 'never'];
const HN_PREFIX = 'hn:';

// ── Preferências (puras; `storage` é qualquer objeto estilo Web Storage) ──
function readBool(storage, key) {
  try { return storage?.getItem(key) === '1'; } catch { return false; }
}
function readStr(storage, key) {
  try { return storage?.getItem(key); } catch { return null; }
}

/** { dataSaver: bool, autoplay: 'always'|'wifi'|'never' } — padrão do app:
 *  economia de dados desligada, reprodução automática só no Wi-Fi. */
export function getSettings(storage) {
  const autoplay = readStr(storage, AUTOPLAY_KEY);
  return {
    dataSaver: readBool(storage, DATA_SAVER_KEY),
    autoplay: AUTOPLAY_VALUES.includes(autoplay) ? autoplay : 'wifi',
  };
}
export function dataSaverEnabled(storage) { return getSettings(storage).dataSaver; }
export function autoplayPref(storage) { return getSettings(storage).autoplay; }

export function setDataSaver(storage, value) {
  const on = value === true;
  try { storage?.setItem(DATA_SAVER_KEY, on ? '1' : '0'); } catch { /* modo privado */ }
  return on;
}

/** Valor inválido → mantém o atual e não grava nada. Devolve o valor vigente. */
export function setAutoplay(storage, value) {
  if (!AUTOPLAY_VALUES.includes(value)) return autoplayPref(storage);
  try { storage?.setItem(AUTOPLAY_KEY, value); } catch { /* modo privado */ }
  return value;
}

export function autoplayLabel(value) {
  return value === 'always' ? 'Sempre' : value === 'never' ? 'Nunca' : 'Somente Wi-Fi';
}

// ── Uso de armazenamento ────────────────────────────────────────────────────
const utf8Len = (s) => {
  try { return new TextEncoder().encode(s).length; }
  catch { return String(s).length; }
};
function usageOf(store) {
  let bytes = 0;
  if (!store) return 0;
  try {
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i);
      if (!k || !k.startsWith(HN_PREFIX)) continue;
      bytes += utf8Len(k) + utf8Len(store.getItem(k) || '');
    }
  } catch { /* ignora */ }
  return bytes;
}

/** Bytes ocupados pelas chaves 'hn:*' do sessionStorage (o cache da API) e
 *  do localStorage (prefs e sessão). No Node, sem localStorage global, soma
 *  só o storage passado — o que permite testar com um storage falso. */
export function storageUsage(storage) {
  const local = typeof localStorage !== 'undefined' ? localStorage : null;
  return usageOf(storage) + (local && local !== storage ? usageOf(local) : 0);
}

export function formatCacheSize(bytes) {
  const b = Math.max(0, Math.trunc(Number(bytes) || 0));
  if (b < 1024) return `${new Intl.NumberFormat('pt-BR').format(b)} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} KB`;
  return `${(b / (1024 * 1024)).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`;
}

/** Apaga as entradas 'hn:*' do sessionStorage (o cache da API). NUNCA toca
 *  o localStorage: favoritos ('hn:favorites'), login e as prefs ficam. */
export function clearCache(storage) {
  const store = storage || (typeof sessionStorage !== 'undefined' ? sessionStorage : null);
  if (!store) return 0;
  const doomed = [];
  try {
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i);
      if (k && k.startsWith(HN_PREFIX)) doomed.push(k);
    }
    for (const k of doomed) store.removeItem(k);
  } catch { /* ignora */ }
  return doomed.length;
}

// ── Diálogo de confirmação ──────────────────────────────────────────────────
// Mesmo visual do confirmDialog do perfil (auth-ui.js, não exportado):
// classes ns-modal-*. O foco inicial fica no Cancelar.
function confirmDialog({ title, message, confirmLabel, danger = false }) {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'ns-modal-overlay stg-confirm';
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

// ── Página ──────────────────────────────────────────────────────────────────
export const SETTINGS_CSS = `
.stg h1{font-size:20px;margin:4px 0 16px}
.stg__invite{display:flex;gap:12px;align-items:center;justify-content:space-between;padding:14px 16px;border:1px solid var(--line,#222);border-radius:14px;margin-bottom:8px;background:rgba(255,138,0,.06)}
.stg__invite p{margin:0}
.stg__sec{margin-top:22px}
.stg__sec>h2{font-size:11px;letter-spacing:2.5px;color:#ff8a00;font-weight:800;margin:0 0 4px;padding:0 4px}
.stg__row{display:flex;align-items:center;gap:14px;padding:14px 4px;border-bottom:1px solid var(--line,#1c1c1c);text-decoration:none;color:inherit;width:100%;background:none;border-left:0;border-right:0;border-top:0;font:inherit;text-align:left;cursor:pointer}
.stg__row:last-child{border-bottom:0}
button.stg__row:hover,a.stg__row:hover{background:rgba(255,255,255,.03)}
.stg__row[disabled]{opacity:.5;cursor:default}
.stg__ic{flex:none;width:38px;height:38px;border-radius:10px;background:rgba(255,138,0,.12);color:#ff8a00;display:grid;place-items:center;font-size:19px}
.stg__ic svg{width:19px;height:19px;fill:currentColor}
.stg__txt{flex:1;min-width:0}
.stg__txt strong{display:block;font-size:14px;font-weight:600}
.stg__txt small{display:block;color:var(--muted,#999);font-size:12px;margin-top:2px;line-height:1.4}
.stg__chev{color:#555;flex:none}
.stg__switch{position:relative;flex:none;width:46px;height:26px;appearance:none;-webkit-appearance:none;background:#222;border-radius:20px;cursor:pointer;transition:background .15s;margin:0}
.stg__switch:checked{background:#ff8a00}
.stg__switch::after{content:"";position:absolute;top:3px;left:3px;width:20px;height:20px;border-radius:50%;background:#fff;transition:left .15s}
.stg__switch:checked::after{left:23px}
.stg__select{flex:none;background:#1a1a1a;color:#fff;border:1px solid #333;border-radius:8px;padding:6px 8px;font:inherit;font-size:13px;max-width:150px}
.stg__danger strong,.stg__danger .stg__ic{color:#ff5252}
.stg__danger .stg__ic{background:rgba(255,82,82,.12)}
.stg__msg{margin-top:10px;font-size:13px;color:#4caf50}
.stg__msg.is-err{color:#ff5252}
`;

let cssInjected = false;
function ensureCss() {
  if (cssInjected || document.getElementById('settings-css')) { cssInjected = true; return; }
  const style = document.createElement('style');
  style.id = 'settings-css';
  style.textContent = SETTINGS_CSS;
  document.head.appendChild(style);
  cssInjected = true;
}

const ICON = {
  user: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 12a5 5 0 1 0-5-5 5 5 0 0 0 5 5Zm0 2c-3.3 0-8 1.7-8 5v1h16v-1c0-3.3-4.7-5-8-5Z"/></svg>',
  id: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2Zm-1 14.5v-1.2h2v1.2Zm1-3.2a3.5 3.5 0 1 1 1.8-6.6 3.5 3.5 0 0 1-1.8 6.6Z"/></svg>',
  age: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6a2 2 0 1 0 2 2 2 2 0 0 0-2-2Zm0-4a8 8 0 0 0-8 8 8 8 0 0 0 8 8 8 8 0 0 0 8-8 8 8 0 0 0-8-8Zm0 14a6 6 0 1 1 6-6 6 6 0 0 1-6 6Z"/></svg>',
  bell: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22a2.4 2.4 0 0 0 2.4-2.4H9.6A2.4 2.4 0 0 0 12 22Zm7-5.3v.8H5v-.8l1.8-1.8V10a5.2 5.2 0 0 1 3.9-5V4a1.3 1.3 0 0 1 2.6 0v1a5.2 5.2 0 0 1 3.9 5v4.9Z"/></svg>',
  saver: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2Zm1 15h-2v-2h2Zm0-4h-2V7h2Z"/></svg>',
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2Zm-2 14.5v-9l7 4.5Z"/></svg>',
  clean: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 14.5a3 3 0 1 0-2.2 3.9L16 21.6a1 1 0 0 0 1.4-1.4l-3.2-3.2A3 3 0 0 0 15 14.5ZM9 3a7 7 0 1 0 5.6 11.2L19 18.6V5.4A7 7 0 0 0 9 3Z"/></svg>',
  shield: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5Zm-1 14.6-3.2-3.2 1.4-1.4 1.8 1.8 4.2-4.2 1.4 1.4Z"/></svg>',
  doc: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 2h9l5 5v15H6Zm8 1.5V8h4.5ZM8 12h8v1.5H8Zm0 4h8v1.5H8Z"/></svg>',
  info: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2Zm1 15h-2v-6h2Zm0-8h-2V7h2Z"/></svg>',
  logout: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 13v-2H7V8l-5 4 5 4v-3Zm3-9H6a2 2 0 0 0-2 2v3h2V6h13v12H6v-3H4v3a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2Z"/></svg>',
  sound: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9Zm12.5 3a3.5 3.5 0 0 0-2-3.2v6.4a3.5 3.5 0 0 0 2-3.2Zm-2-7.5v2.1a5.5 5.5 0 0 1 0 11.2v2.1a7.5 7.5 0 0 0 0-15.4Z"/></svg>',
  trash: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 7h12l-1 13H7Zm3-4h6l1 2h4v2H4V5h4Zm-2 6h2v8H7Zm4 0h2v8h-2Zm4 0h2v8h-2Z"/></svg>',
};

const row = ({ icon, title, sub = '', href = null, id = '', extra = '', danger = false }) => {
  const inner = `<span class="stg__ic" aria-hidden="true">${icon}</span>`
    + `<span class="stg__txt"><strong>${esc(title)}</strong>${sub ? `<small>${sub}</small>` : ''}</span>${extra}`;
  const cls = `stg__row${danger ? ' stg__danger' : ''}`;
  if (href) return `<a class="${cls}" href="${esc(href)}" ${href.startsWith('/') ? 'data-link' : 'target="_blank" rel="noopener"'}${id ? ` id="${id}"` : ''}>${inner}<span class="stg__chev" aria-hidden="true">›</span></a>`;
  return `<div class="${cls}"${id ? ` id="${id}"` : ''}>${inner}</div>`;
};

/** Monta a tela /configuracoes em host.$app. Devolve cleanup. */
export function mountSettingsPage(host) {
  const { $app, setMeta, navigate, current } = host;
  setMeta({ title: 'Configurações', path: '/configuracoes', robots: 'noindex,nofollow' });
  ensureCss();
  let dead = false;
  $app.innerHTML = `<div class="wrap narrow stg"><h1>Configurações</h1>
    <div class="skel skel--row"></div><div class="skel skel--row"></div><div class="skel skel--row"></div></div>`;

  const prefs = getSettings(typeof localStorage !== 'undefined' ? localStorage : null);
  const session = typeof sessionStorage !== 'undefined' ? sessionStorage : null;
  const store = typeof localStorage !== 'undefined' ? localStorage : null;

  // Seções públicas (Dados, Sobre) sempre visíveis; Conta e Sessão só logado.
  const render = (logged) => {
    const cacheBytes = storageUsage(session);
    $app.innerHTML = `<div class="wrap narrow stg"><h1>Configurações</h1>
      ${logged ? '' : `<div class="stg__invite"><p><strong>Entre para gerenciar sua conta.</strong><br><span class="muted">Nome, ID, idade, sair e excluir ficam no seu perfil.</span></p><a class="btn" href="/entrar?next=/configuracoes" data-link>Entrar</a></div>`}
      ${logged ? `<section class="stg__sec" aria-label="Conta"><h2>CONTA</h2>
        ${row({ icon: ICON.user, title: 'Editar nome', sub: 'Nome de exibição', href: '/perfil' })}
        ${row({ icon: ICON.id, title: 'Editar ID', sub: 'Seu @ de usuário', href: '/perfil' })}
        ${row({ icon: ICON.age, title: 'Mostrar minha idade', sub: 'Exibe sua idade no seu perfil público', href: '/perfil' })}
      </section>` : ''}
      <section class="stg__sec" aria-label="Notificações"><h2>NOTIFICAÇÕES</h2>
        <div class="stg__row"><span class="stg__ic" aria-hidden="true">${ICON.bell}</span>
          <span class="stg__txt"><strong>Notificações neste navegador</strong><small id="stg-push-sub">Verificando…</small></span>
          <input type="checkbox" class="stg__switch" id="stg-push" role="switch" aria-label="Notificações neste navegador" disabled></div>
        <p class="stg__msg" id="stg-push-msg" role="status" aria-live="polite" hidden></p>
        <div class="stg__row"><span class="stg__ic" aria-hidden="true">${ICON.bell}</span>
          <span class="stg__txt"><strong>Receber alertas no celular</strong><small>Baixe o app Horizonte News para receber os alertas.</small></span>
          <a class="btn btn--ghost" href="${esc(CONFIG.playStoreUrl)}" target="_blank" rel="noopener">Baixar o app</a></div>
      </section>
      <section class="stg__sec" aria-label="Som"><h2>SOM</h2>
        <div class="stg__row"><span class="stg__ic" aria-hidden="true">${ICON.sound}</span>
          <span class="stg__txt"><strong>Música ambiente</strong><small>Toca no perfil e no ranking</small></span>
          <input type="checkbox" class="stg__switch" id="stg-sound" role="switch" aria-label="Música ambiente" ${soundEnabled(store) ? 'checked' : ''}></div>
      </section>
      <section class="stg__sec" aria-label="Dados e armazenamento"><h2>DADOS E ARMAZENAMENTO</h2>
        <div class="stg__row"><span class="stg__ic" aria-hidden="true">${ICON.saver}</span>
          <span class="stg__txt"><strong>Economia de dados</strong><small>Reduz qualidade de imagens</small></span>
          <input type="checkbox" class="stg__switch" id="stg-datasaver" role="switch" aria-label="Economia de dados" ${prefs.dataSaver ? 'checked' : ''}></div>
        <div class="stg__row"><span class="stg__ic" aria-hidden="true">${ICON.play}</span>
          <span class="stg__txt"><strong>Reprodução automática</strong><small id="stg-autoplay-sub">${esc(autoplayLabel(prefs.autoplay))}</small></span>
          <select class="stg__select" id="stg-autoplay" aria-label="Reprodução automática">
            ${AUTOPLAY_VALUES.map((v) => `<option value="${v}" ${v === prefs.autoplay ? 'selected' : ''}>${autoplayLabel(v)}</option>`).join('')}
          </select></div>
        <div class="stg__row"><span class="stg__ic" aria-hidden="true">${ICON.clean}</span>
          <span class="stg__txt"><strong>Limpar dados em cache</strong><small id="stg-cache-sub">${esc(formatCacheSize(cacheBytes))} em cache</small></span>
          <button type="button" class="btn btn--ghost" id="stg-clear-cache" ${cacheBytes > 0 ? '' : 'disabled'}>Limpar</button></div>
        <p class="stg__msg" id="stg-msg" role="status" aria-live="polite" hidden></p>
      </section>
      <section class="stg__sec" aria-label="Sobre"><h2>SOBRE</h2>
        ${row({ icon: ICON.doc, title: 'Termos de Uso', sub: 'Leia nossos termos de uso', href: '/termos' })}
        ${row({ icon: ICON.shield, title: 'Política de Privacidade', sub: 'Leia nossa política de privacidade', href: '/privacidade' })}
        ${row({ icon: ICON.info, title: 'Versão', sub: SETTINGS_VERSION })}
      </section>
      ${logged ? `<section class="stg__sec" aria-label="Sessão"><h2>SESSÃO</h2>
        <button type="button" class="stg__row stg__danger" id="stg-logout"><span class="stg__ic" aria-hidden="true">${ICON.logout}</span>
          <span class="stg__txt"><strong>Sair da conta</strong><small>Seu progresso e XP estão salvos.</small></span></button>
        ${row({ icon: ICON.trash, title: 'Excluir minha conta', sub: 'Apaga todos os dados permanentemente — gerenciar no perfil', href: '/perfil', danger: true })}
      </section>` : ''}
    </div>`;

    document.getElementById('stg-datasaver')?.addEventListener('change', (e) => {
      setDataSaver(store, e.target.checked);
    });
    // Música ambiente: mudo persistido (o app não tem botão de mudo).
    document.getElementById('stg-sound')?.addEventListener('change', (e) => {
      setSoundEnabled(store, e.target.checked);
    });
    document.getElementById('stg-autoplay')?.addEventListener('change', (e) => {
      const v = setAutoplay(store, e.target.value);
      e.target.value = v; // valor inválido volta ao atual
      const sub = document.getElementById('stg-autoplay-sub');
      if (sub) sub.textContent = autoplayLabel(v);
    });
    document.getElementById('stg-clear-cache')?.addEventListener('click', (e) => {
      const btn = e.currentTarget;
      clearCache(session);
      const bytes = storageUsage(session);
      const sub = document.getElementById('stg-cache-sub');
      if (sub) sub.textContent = `${formatCacheSize(bytes)} em cache`;
      btn.disabled = true;
      const msg = document.getElementById('stg-msg');
      if (msg) { msg.textContent = 'Cache limpo com sucesso!'; msg.hidden = false; }
    });
    // Interruptor de push web (OneSignal): o estado reflete permissão +
    // optedIn do SDK, nunca só localStorage. Ligar pede a permissão do
    // navegador e faz optIn; desligar faz optOut() de verdade.
    const pushSwitch = document.getElementById('stg-push');
    const pushSub = document.getElementById('stg-push-sub');
    const pushMsg = document.getElementById('stg-push-msg');
    const sayPush = (text) => { if (pushMsg) { pushMsg.textContent = text || ''; pushMsg.hidden = !text; } };
    if (pushSwitch) {
      let pushOs = null, pushM = null;
      const paintPush = (state) => {
        if (!pushM) return;
        pushSwitch.checked = pushM.pushSwitchChecked(state);
        pushSwitch.disabled = !state.supported;
        if (pushSub) pushSub.textContent = pushM.pushSwitchSubtitle(state);
      };
      import('./onesignal-web.js').then(async (m) => {
        if (dead || !current()) return;
        pushM = m;
        // init (não só o carregamento): o switch só habilita com o SDK pronto.
        pushOs = await m.initOneSignalWeb();
        if (dead || !current()) return;
        paintPush(m.pushStateFrom(pushOs));
      }).catch(() => {
        if (dead || !current()) return;
        pushSwitch.disabled = true;
        if (pushSub) pushSub.textContent = 'Este navegador não aceita notificações push.';
      });
      pushSwitch.addEventListener('change', async (e) => {
        const want = e.target.checked;
        if (!pushOs || !pushM) { e.target.checked = false; sayPush('Notificações indisponíveis neste navegador.'); return; }
        pushSwitch.disabled = true;
        sayPush('');
        if (want) {
          const granted = await pushM.requestPushPermission(pushOs);
          if (!granted) {
            e.target.checked = false;
            pushSwitch.disabled = false;
            paintPush(pushM.pushStateFrom(pushOs));
            sayPush('Permissão negada. Libere as notificações nas configurações do navegador para ativar.');
            return;
          }
          const ok = await pushM.setPushOptIn(pushOs, true);
          pushSwitch.disabled = false;
          if (ok) { paintPush(pushM.pushStateFrom(pushOs)); sayPush('Notificações ativadas neste navegador!'); }
          else { e.target.checked = false; sayPush('Não foi possível ativar agora. Tente novamente.'); }
        } else {
          const ok = await pushM.setPushOptIn(pushOs, false);
          pushSwitch.disabled = false;
          if (ok) { paintPush(pushM.pushStateFrom(pushOs)); sayPush('Notificações desativadas neste navegador.'); }
          else { e.target.checked = true; sayPush('Não foi possível desativar agora. Tente novamente.'); }
        }
      });
    }
    document.getElementById('stg-logout')?.addEventListener('click', async () => {
      // Mesmo fluxo do perfil: confirmação, logout, volta ao início. O
      // cabeçalho se atualiza sozinho (initHeader escuta onUserChange).
      const ok = await confirmDialog({
        title: 'Sair da conta?',
        message: 'Seu progresso e XP estão salvos.\nVocê pode entrar novamente a qualquer momento.',
        confirmLabel: 'Sair',
      });
      if (!ok || dead || !current()) return;
      await F.logout();
      navigate('/');
    });
  };

  F.currentUser().then((user) => {
    if (dead || !current()) return;
    render(!!user);
  }).catch(() => {
    // Sem SDK: trata como deslogado, mas as seções públicas continuam visíveis.
    if (dead || !current()) return;
    render(false);
  });

  return () => {
    dead = true;
    document.querySelector('.stg-confirm')?.remove();
  };
}
