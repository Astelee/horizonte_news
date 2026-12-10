// Botão flutuante "Fale Conosco" do portal — espelha
// lib/widgets/support_fab.dart (overlay global do app).
//
// Regras do app, replicadas:
//  - Visível só em home, categoria, favoritos, mais lidas, ranking e
//    notificações (horizonNow e eventos não existem no portal — sem FAB
//    nelas, por não existirem). FORA em perfil, detalhe, configurações,
//    check-in, pet, assinatura, chat, login e vídeo em tela cheia.
//  - Oculto sem login, com diálogo/menu/drawer aberto.
//  - 56 px laranja, ícone de chat, selo vermelho 99+ no canto.
//  - Arrastar (Pointer Events) com snap na borda mais próxima; persiste
//    lado+altura (localStorage hn:support_fab_side / hn:support_fab_y).
//  - Durante o arrasto surge um "X" de 64 px na base — soltar dentro fecha
//    SÓ EM MEMÓRIA (volta ao abrir o menu lateral ou ao recarregar) + toast.
//  - Contagem: support_conversations/{uid}.unreadUser (watchSupportUnread,
//    o mesmo do sino).
//
// Diferenças documentadas em relação ao app:
//  - O app esconde o FAB com o teclado aberto; a web não tem sinal
//    confiável de teclado aberto — o botão fica fixo e pode ficar atrás do
//    teclado virtual em telas de texto (ele não aparece nessas telas: o
//    chat /atendimento não está nas rotas com FAB).
//  - O portal não tem evento de "drawer abriu": o fechamento em memória é
//    desfeito na próxima reavaliação de visibilidade com o drawer aberto
//    (o clique no #burger dispara a reavaliação), o que equivale ao app.
// ES module: as funções puras são testáveis em Node; só initSupportFab
// toca o DOM (com dependências injetáveis para os testes).
import { watchSupportUnread, formatUnreadBadge } from './notifications.js';
import * as F from './firebase.js';
import { showToast } from './toast.js';

export const SUPPORT_FAB_SIDE_KEY = 'hn:support_fab_side';
export const SUPPORT_FAB_Y_KEY = 'hn:support_fab_y';
export const SUPPORT_FAB_SIZE = 56;
export const SUPPORT_FAB_CLOSE_SIZE = 64;
export const SUPPORT_FAB_EDGE = 12; // distância da borda ao soltar

// Rotas do portal com FAB (mapeamento das rotas do app com FAB).
export const FAB_ROUTES = ['/', '/favoritos', '/mais-lidas', '/ranking', '/notificacoes'];
export function isFabRoute(path = '/') {
  const p = String(path || '/').split('?')[0].split('#')[0].replace(/\/+$/, '') || '/';
  if (FAB_ROUTES.includes(p)) return true;
  return p.startsWith('/categoria/');
}

/** Posição do botão: lado ('left'|'right') + topo em px (limitado à tela).
 *  Sem altura salva, 70% da altura da viewport (igual ao padrão do app,
 *  que nasce no terço inferior). Puro. */
export function fabPosition({ side = 'right', y = null, viewportH = 800 } = {}) {
  const h = Math.max(200, Number(viewportH) || 800);
  const top = y == null
    ? Math.round(h * 0.7)
    : Math.min(Math.max(Math.trunc(y), 80), Math.max(80, h - SUPPORT_FAB_SIZE - 20));
  return { side: side === 'left' ? 'left' : 'right', top };
}

/** Borda mais próxima do ponto x (para o snap ao soltar). Puro. */
export const snapSide = (x, viewportW = 800) => (x < (Number(viewportW) || 800) / 2 ? 'left' : 'right');

/** O ponto (x, y) caiu dentro da zona do "X" (64 px, base, centralizado)?
 *  Puro. */
export function dropInCloseZone(x, y, viewportW = 800, viewportH = 800) {
  const s = SUPPORT_FAB_CLOSE_SIZE;
  const zx = ((Number(viewportW) || 800) - s) / 2;
  const zy = (Number(viewportH) || 800) - s - 16;
  return x >= zx && x <= zx + s && y >= zy && y <= zy + s;
}

export function loadFabPosition(storage) {
  let side = 'right', y = null;
  try {
    const s = storage?.getItem?.(SUPPORT_FAB_SIDE_KEY);
    if (s === 'left' || s === 'right') side = s;
    const rawY = storage?.getItem?.(SUPPORT_FAB_Y_KEY);
    const v = rawY == null ? NaN : Number(rawY);
    if (Number.isFinite(v)) y = v;
  } catch { /* sem storage: padrão */ }
  return { side, y };
}
export function saveFabPosition(storage, { side, y }) {
  try {
    storage?.setItem?.(SUPPORT_FAB_SIDE_KEY, side);
    storage?.setItem?.(SUPPORT_FAB_Y_KEY, String(Math.round(y)));
  } catch { /* sem storage: ignora */ }
}

export const SUPPORT_FAB_CSS = `
.supfab{position:fixed;z-index:60;width:56px;height:56px;border-radius:50%;background:linear-gradient(135deg,#ff6b00,#ff8c3a);color:#fff;display:grid;place-items:center;box-shadow:0 4px 16px rgba(0,0,0,.45);cursor:grab;touch-action:none;text-decoration:none}
.supfab:active{cursor:grabbing}
.supfab svg{width:26px;height:26px;fill:currentColor;pointer-events:none}
.supfab__badge{position:absolute;top:-4px;right:-4px;min-width:20px;height:20px;padding:0 5px;border-radius:999px;background:#e53935;color:#fff;font-size:11px;font-weight:800;line-height:20px;text-align:center;border:2px solid #000;pointer-events:none}
.supfab__close{position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:61;width:64px;height:64px;border-radius:50%;background:rgba(255,255,255,.08);border:2px dashed rgba(255,255,255,.5);color:#fff;display:grid;place-items:center;font-size:28px;pointer-events:none}
.supfab__close.is-over{background:rgba(229,57,53,.35);border-color:#e53935}
`;

const CHAT_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 11.5a8.5 8.5 0 0 1-12.4 7.5L3 21l2-5.6A8.5 8.5 0 1 1 21 11.5z"/></svg>';

let cssInjected = false;
function ensureCss(doc) {
  if (cssInjected || !doc) return;
  if (doc.getElementById && doc.getElementById('support-fab-css')) { cssInjected = true; return; }
  const style = doc.createElement('style');
  style.id = 'support-fab-css';
  style.textContent = SUPPORT_FAB_CSS;
  doc.head.appendChild(style);
  cssInjected = true;
}

const drawerOpen = (doc) => {
  const d = doc?.getElementById?.('drawer');
  return !!d && !d.hidden && d.classList?.contains('open');
};
const modalOpen = (doc) => !!doc?.querySelector?.('.ns-modal-overlay');

/** Monta o FAB global (nó fora de #app). Devolve a função de destruir.
 *  `env` injeta as dependências (testes): doc, storage, firebase, watch,
 *  showToastFn e win (viewport + listeners). */
export function initSupportFab(env = {}) {
  const doc = env.doc || (typeof document !== 'undefined' ? document : null);
  if (!doc || !doc.createElement || !doc.body) return () => {};
  const storage = env.storage || (typeof localStorage !== 'undefined' ? localStorage : null);
  const firebase = env.firebase || F;
  const watch = env.watch || watchSupportUnread;
  const toast = env.showToastFn || showToast;
  const win = env.win || (typeof window !== 'undefined' ? window : null);
  const vw = () => (win?.innerWidth || 800);
  const vh = () => (win?.innerHeight || 800);
  ensureCss(doc);

  const saved = loadFabPosition(storage);
  const state = {
    user: null, unread: 0, closedInMemory: false,
    side: saved.side, y: saved.y, dragging: false, moved: false,
  };

  const btn = doc.createElement('a');
  btn.className = 'supfab';
  btn.href = '/atendimento';
  btn.setAttribute('data-link', '');
  btn.setAttribute('aria-label', 'Fale conosco');
  btn.innerHTML = `${CHAT_SVG}<span class="supfab__badge" hidden></span>`;
  btn.hidden = true;
  const closeZone = doc.createElement('div');
  closeZone.className = 'supfab__close';
  closeZone.setAttribute('aria-hidden', 'true');
  closeZone.textContent = '×';
  closeZone.hidden = true;
  doc.body.appendChild(btn);
  doc.body.appendChild(closeZone);

  const place = () => {
    const { side, top } = fabPosition({ side: state.side, y: state.y, viewportH: vh() });
    btn.style.top = `${top}px`;
    btn.style.left = side === 'left' ? `${SUPPORT_FAB_EDGE}px` : `${vw() - SUPPORT_FAB_SIZE - SUPPORT_FAB_EDGE}px`;
    btn.style.transform = '';
  };

  const paintBadge = () => {
    const badge = btn.querySelector('.supfab__badge');
    if (!badge) return;
    const text = formatUnreadBadge(state.unread);
    badge.textContent = text;
    badge.hidden = text === '';
  };

  const visible = () => {
    if (!state.user) return false;
    if (state.closedInMemory) return false;
    if (typeof location !== 'undefined' && !isFabRoute(location.pathname)) return false;
    if (drawerOpen(doc) || modalOpen(doc)) return false;
    return true;
  };

  const update = () => {
    // Abrir o drawer desfaz o fechamento em memória (igual ao app).
    if (drawerOpen(doc)) state.closedInMemory = false;
    const show = visible();
    btn.hidden = !show;
    if (show) { place(); paintBadge(); }
  };

  let unwatch = null;
  const startFor = (uid) => {
    try { if (unwatch) unwatch(); } catch { /* ignora */ }
    unwatch = null;
    if (!uid) { state.unread = 0; paintBadge(); return; }
    try {
      unwatch = watch(uid, (n) => { state.unread = Number(n) || 0; paintBadge(); });
    } catch { /* sem tempo real: selo fica em 0 */ }
  };

  // ── Arrastar (Pointer Events) ────────────────────────────────────────────
  let startX = 0, startY = 0, pointerId = null;
  const onPointerDown = (e) => {
    if (e.button != null && e.button !== 0) return;
    state.dragging = true; state.moved = false;
    startX = e.clientX; startY = e.clientY; pointerId = e.pointerId;
    try { btn.setPointerCapture?.(e.pointerId); } catch { /* sem captura */ }
    closeZone.hidden = false;
    closeZone.classList?.remove('is-over');
    e.preventDefault?.();
  };
  const onPointerMove = (e) => {
    if (!state.dragging || (pointerId != null && e.pointerId !== pointerId)) return;
    const dx = e.clientX - startX, dy = e.clientY - startY;
    if (Math.abs(dx) + Math.abs(dy) > 8) state.moved = true;
    if (!state.moved) return;
    btn.style.left = `${Math.min(Math.max(e.clientX - SUPPORT_FAB_SIZE / 2, 0), vw() - SUPPORT_FAB_SIZE)}px`;
    btn.style.top = `${Math.min(Math.max(e.clientY - SUPPORT_FAB_SIZE / 2, 0), vh() - SUPPORT_FAB_SIZE)}px`;
    closeZone.classList?.toggle('is-over', dropInCloseZone(e.clientX, e.clientY, vw(), vh()));
  };
  const onPointerUp = (e) => {
    if (!state.dragging) return;
    state.dragging = false;
    closeZone.hidden = true;
    closeZone.classList?.remove('is-over');
    if (!state.moved) return; // foi um toque: deixa o link navegar
    if (dropInCloseZone(e.clientX, e.clientY, vw(), vh())) {
      // Fecha SÓ EM MEMÓRIA (volta ao abrir o drawer ou recarregar).
      state.closedInMemory = true;
      btn.hidden = true;
      toast('Botão fechado. Ele volta ao abrir o menu lateral ou ao reabrir o app.');
      return;
    }
    state.side = snapSide(e.clientX, vw());
    state.y = Math.min(Math.max(e.clientY - SUPPORT_FAB_SIZE / 2, 0), vh() - SUPPORT_FAB_SIZE);
    saveFabPosition(storage, { side: state.side, y: state.y });
    place();
  };
  const onPointerCancel = () => {
    state.dragging = false;
    closeZone.hidden = true;
    place();
  };
  // Um arrasto não pode virar navegação para /atendimento.
  const onClick = (e) => {
    if (state.moved) { e.preventDefault(); e.stopPropagation(); state.moved = false; }
  };

  btn.addEventListener('pointerdown', onPointerDown);
  btn.addEventListener('pointermove', onPointerMove);
  btn.addEventListener('pointerup', onPointerUp);
  btn.addEventListener('pointercancel', onPointerCancel);
  btn.addEventListener('click', onClick, true);

  const onNav = () => setTimeout(update, 0);
  const onResize = () => { if (!btn.hidden) place(); };
  if (win?.addEventListener) win.addEventListener('resize', onResize);
  if (doc.addEventListener) {
    doc.addEventListener('click', onNav);
    doc.defaultView?.addEventListener?.('popstate', onNav);
  }

  // ── Conta ────────────────────────────────────────────────────────────────
  let authUnsub = null;
  (async () => {
    try {
      const user = await firebase.currentUser();
      if (user) { state.user = user; startFor(user.uid); }
      authUnsub = await firebase.onUserChange((u) => {
        state.user = u || null;
        if (u) startFor(u.uid);
        else { startFor(null); }
        update();
      });
    } catch { /* sem SDK: o FAB fica oculto */ }
    update();
  })();
  update();

  return () => {
    try { if (unwatch) unwatch(); } catch { /* ignora */ }
    try { if (authUnsub) authUnsub(); } catch { /* ignora */ }
    if (win?.removeEventListener) win.removeEventListener('resize', onResize);
    if (doc.removeEventListener) doc.removeEventListener('click', onNav);
    doc.defaultView?.removeEventListener?.('popstate', onNav);
    btn.remove?.();
    closeZone.remove?.();
  };
}
