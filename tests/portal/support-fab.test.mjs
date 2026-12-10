// Testes do botão flutuante "Fale Conosco" (item 5 — paridade site↔app).
// Cobre rotas com FAB, posição/snap, zona do "X", persistência e o ciclo
// de vida (só logado, some com drawer/modal, fecha só em memória).
// Rodar:  TZ=America/Fortaleza node --test tests/portal/support-fab.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SUPPORT_FAB_SIDE_KEY, SUPPORT_FAB_Y_KEY, SUPPORT_FAB_CLOSE_SIZE,
  isFabRoute, fabPosition, snapSide, dropInCloseZone,
  loadFabPosition, saveFabPosition, initSupportFab,
} from '../../public/portal/js/support-fab.js';
import { formatUnreadBadge } from '../../public/portal/js/notifications.js';

// ── Rotas ───────────────────────────────────────────────────────────────────
test('isFabRoute: só home, categoria, favoritos, mais lidas, ranking e notificações', () => {
  for (const ok of ['/', '/categoria/politica', '/categoria/horizonte', '/favoritos', '/mais-lidas', '/ranking', '/notificacoes']) {
    assert.equal(isFabRoute(ok), true, ok);
  }
  for (const no of ['/perfil', '/materia/abc', '/configuracoes', '/check-in', '/pets', '/atendimento', '/premium', '/minha-assinatura', '/entrar', '/cadastro', '/busca', '/contato']) {
    assert.equal(isFabRoute(no), false, no);
  }
  assert.equal(isFabRoute('/categoria/politica?x=1'), true);
  assert.equal(isFabRoute('/ranking/'), true); // barra final ignorada
});

// ── Posição / snap / zona do X ──────────────────────────────────────────────
test('fabPosition: padrão 70% da altura; altura salva é limitada à tela', () => {
  assert.deepEqual(fabPosition({ viewportH: 800 }), { side: 'right', top: 560 });
  assert.deepEqual(fabPosition({ side: 'left', y: 300, viewportH: 800 }), { side: 'left', top: 300 });
  assert.equal(fabPosition({ y: 10, viewportH: 800 }).top, 80);
  assert.equal(fabPosition({ y: 9999, viewportH: 800 }).top, 800 - 56 - 20);
  assert.equal(fabPosition({ side: 'meio', viewportH: 800 }).side, 'right');
});

test('snapSide: metade esquerda → left; metade direita (inclui o meio) → right', () => {
  assert.equal(snapSide(100, 800), 'left');
  assert.equal(snapSide(399, 800), 'left');
  assert.equal(snapSide(400, 800), 'right');
  assert.equal(snapSide(700, 800), 'right');
});

test('dropInCloseZone: só dentro do quadrado de 64 px na base centralizada', () => {
  const cx = 400, cy = 800 - SUPPORT_FAB_CLOSE_SIZE - 16 + SUPPORT_FAB_CLOSE_SIZE / 2; // centro da zona
  assert.equal(SUPPORT_FAB_CLOSE_SIZE, 64);
  assert.equal(dropInCloseZone(cx, cy, 800, 800), true);
  assert.equal(dropInCloseZone(100, 100, 800, 800), false);
  assert.equal(dropInCloseZone(cx, 100, 800, 800), false);
  assert.equal(dropInCloseZone(368, 720, 800, 800), true); // canto da zona
  assert.equal(dropInCloseZone(367, 720, 800, 800), false);
});

// ── Selo ────────────────────────────────────────────────────────────────────
test('formatUnreadBadge: some em 0, número até 99, teto 99+', () => {
  assert.equal(formatUnreadBadge(0), '');
  assert.equal(formatUnreadBadge(1), '1');
  assert.equal(formatUnreadBadge(99), '99');
  assert.equal(formatUnreadBadge(100), '99+');
  assert.equal(formatUnreadBadge(250), '99+');
  assert.equal(formatUnreadBadge(-5), '');
  assert.equal(formatUnreadBadge(null), '');
  assert.equal(formatUnreadBadge('3'), '3');
});

// ── Persistência ────────────────────────────────────────────────────────────
class FakeStorage {
  constructor() { this.map = new Map(); }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k, v) { this.map.set(k, String(v)); }
}

test('load/saveFabPosition: ida e volta; lado inválido volta para right', () => {
  const st = new FakeStorage();
  assert.deepEqual(loadFabPosition(st), { side: 'right', y: null });
  saveFabPosition(st, { side: 'left', y: 432 });
  assert.equal(st.getItem(SUPPORT_FAB_SIDE_KEY), 'left');
  assert.equal(st.getItem(SUPPORT_FAB_Y_KEY), '432');
  assert.deepEqual(loadFabPosition(st), { side: 'left', y: 432 });
  st.setItem(SUPPORT_FAB_SIDE_KEY, 'meio');
  assert.equal(loadFabPosition(st).side, 'right');
  assert.deepEqual(loadFabPosition(null), { side: 'right', y: null });
  saveFabPosition(null, { side: 'left', y: 1 }); // sem storage: não lança
});

// ── Ciclo de vida (DOM falso) ───────────────────────────────────────────────
class FakeEl {
  constructor(tag) {
    this.tagName = tag;
    this.className = '';
    this.style = {};
    this.hidden = false;
    this.textContent = '';
    this.innerHTML = '';
    this.attrs = {};
    this.listeners = {};
    this._classes = new Set();
    this.classList = {
      add: (c) => this._classes.add(c),
      remove: (c) => this._classes.delete(c),
      toggle: (c, force) => {
        if (force === undefined) { if (this._classes.has(c)) this._classes.delete(c); else this._classes.add(c); }
        else if (force) this._classes.add(c); else this._classes.delete(c);
      },
      contains: (c) => this._classes.has(c),
    };
    this.removed = false;
    this.badge = null;
  }
  setAttribute(k, v) { this.attrs[k] = v; }
  addEventListener(t, fn) { (this.listeners[t] ||= []).push(fn); }
  removeEventListener(t, fn) { this.listeners[t] = (this.listeners[t] || []).filter((f) => f !== fn); }
  appendChild(el) { return el; }
  querySelector(sel) {
    if (sel === '.supfab__badge') { if (!this.badge) this.badge = new FakeEl('span'); return this.badge; }
    return null;
  }
  remove() { this.removed = true; }
  fire(type, e = {}) {
    for (const fn of this.listeners[type] || []) fn({ ...e, target: this, preventDefault: () => {}, stopPropagation: () => {} });
  }
}

function fakeDoc() {
  const bodyChildren = [];
  const drawerEl = { hidden: true, classList: { contains: () => false } };
  const doc = {
    head: { appendChild: () => {} },
    body: { appendChild: (el) => bodyChildren.push(el) },
    children: bodyChildren,
    drawerEl,
    listeners: {},
    createElement: (tag) => new FakeEl(tag),
    getElementById: (id) => (id === 'drawer' ? drawerEl : null),
    querySelector: () => null,
    addEventListener: (t, fn) => { (doc.listeners[t] ||= []).push(fn); },
    removeEventListener: (t, fn) => { doc.listeners[t] = (doc.listeners[t] || []).filter((f) => f !== fn); },
  };
  return doc;
}
const fakeWin = () => ({
  innerWidth: 800, innerHeight: 800, listeners: {},
  addEventListener(t, fn) { (this.listeners[t] ||= []).push(fn); },
  removeEventListener(t, fn) { this.listeners[t] = (this.listeners[t] || []).filter((f) => f !== fn); },
});
const tick = (ms = 10) => new Promise((r) => setTimeout(r, ms));

function setup({ unread = 3, user = { uid: 'u1' }, pathname = '/' } = {}) {
  const doc = fakeDoc();
  const storage = new FakeStorage();
  const toasts = [];
  const win = fakeWin();
  globalThis.location = { pathname };
  const firebase = {
    currentUser: async () => user,
    onUserChange: async (cb) => { cb(user); return () => {}; },
  };
  const watch = (uid, cb) => { cb(unread); return () => {}; };
  const destroy = initSupportFab({ doc, storage, win, firebase, watch, showToastFn: (t) => toasts.push(t) });
  const btn = doc.children[0];
  const closeZone = doc.children[1];
  return { doc, storage, win, toasts, btn, closeZone, destroy };
}

test('initSupportFab: logado na home → visível, com selo das não-lidas', async () => {
  const s = setup({ unread: 3 });
  try {
    await tick();
    assert.equal(s.btn.hidden, false);
    assert.equal(s.btn.badge.textContent, '3');
    assert.equal(s.btn.badge.hidden, false);
    assert.equal(s.btn.style.top, '560px');
  } finally { s.destroy(); delete globalThis.location; }
});

test('initSupportFab: sem não-lidas o selo some; deslogado o botão some', async () => {
  const s = setup({ unread: 0 });
  try {
    await tick();
    assert.equal(s.btn.hidden, false);
    assert.equal(s.btn.badge.hidden, true);
  } finally { s.destroy(); delete globalThis.location; }
  const s2 = setup({ user: null });
  try {
    await tick();
    assert.equal(s2.btn.hidden, true);
  } finally { s2.destroy(); delete globalThis.location; }
});

test('initSupportFab: fora das rotas com FAB o botão some (navegação)', async () => {
  const s = setup({ pathname: '/' });
  try {
    await tick();
    assert.equal(s.btn.hidden, false);
    globalThis.location.pathname = '/perfil';
    s.doc.listeners.click.forEach((fn) => fn({}));
    await tick();
    assert.equal(s.btn.hidden, true);
    globalThis.location.pathname = '/ranking';
    s.doc.listeners.click.forEach((fn) => fn({}));
    await tick();
    assert.equal(s.btn.hidden, false);
  } finally { s.destroy(); delete globalThis.location; }
});

test('initSupportFab: arrastar para a esquerda faz snap e persiste lado+altura', async () => {
  const s = setup({});
  try {
    await tick();
    s.btn.fire('pointerdown', { button: 0, clientX: 700, clientY: 500, pointerId: 1 });
    assert.equal(s.closeZone.hidden, false);
    s.btn.fire('pointermove', { clientX: 100, clientY: 520, pointerId: 1 });
    s.btn.fire('pointerup', { clientX: 100, clientY: 520, pointerId: 1 });
    assert.equal(s.storage.getItem(SUPPORT_FAB_SIDE_KEY), 'left');
    assert.equal(s.storage.getItem(SUPPORT_FAB_Y_KEY), '492');
    assert.equal(s.btn.hidden, false);
  } finally { s.destroy(); delete globalThis.location; }
});

test('initSupportFab: soltar no X fecha só em memória + toast; abrir o drawer devolve', async () => {
  const s = setup({});
  try {
    await tick();
    s.btn.fire('pointerdown', { button: 0, clientX: 700, clientY: 500, pointerId: 1 });
    s.btn.fire('pointermove', { clientX: 400, clientY: 750, pointerId: 1 });
    assert.equal(s.closeZone.classList.contains('is-over'), true);
    s.btn.fire('pointerup', { clientX: 400, clientY: 750, pointerId: 1 });
    assert.equal(s.btn.hidden, true);
    assert.deepEqual(s.toasts, ['Botão fechado. Ele volta ao abrir o menu lateral ou ao reabrir o app.']);
    assert.equal(s.storage.getItem(SUPPORT_FAB_SIDE_KEY), null); // nada persistido ao fechar
    // Abrir o drawer desfaz o fechamento em memória.
    s.doc.drawerEl.hidden = false;
    s.doc.drawerEl.classList.contains = () => true;
    s.doc.listeners.click.forEach((fn) => fn({}));
    await tick();
    assert.equal(s.btn.hidden, true); // drawer aberto: continua oculto
    s.doc.drawerEl.hidden = true;
    s.doc.drawerEl.classList.contains = () => false;
    s.doc.listeners.click.forEach((fn) => fn({}));
    await tick();
    assert.equal(s.btn.hidden, false); // drawer fechado: voltou
  } finally { s.destroy(); delete globalThis.location; }
});
