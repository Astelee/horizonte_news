// Testes do toast compartilhado do portal (toast.js).
// Rodar:  node --test tests/portal/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { showToast, TOAST_MS, TOAST_GAP_MS } from '../../public/portal/js/toast.js';

// DOM mínimo: o suficiente para o toast criar/reusar o elemento.
class FakeEl {
  constructor() {
    this.className = '';
    this.textContent = '';
    this.attrs = {};
    this._classes = new Set();
    this.classList = {
      add: (c) => this._classes.add(c),
      remove: (c) => this._classes.delete(c),
      contains: (c) => this._classes.has(c),
    };
    this._t = undefined;
  }
  setAttribute(k, v) { this.attrs[k] = v; }
}
function fakeDoc() {
  const els = [];
  const body = { appendChild: (el) => els.push(el) };
  return {
    els,
    body,
    querySelector: (sel) => els.find((el) => el.className.split(' ').includes(sel.slice(1))) || null,
    createElement: () => new FakeEl(),
  };
}

test('showToast: um elemento só; o segundo aviso espera a vez', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const doc = fakeDoc();
  assert.equal(showToast('Missão', doc), true);
  const el = doc.els[0];
  assert.equal(el.attrs.role, 'status');
  assert.equal(showToast('Comentário', doc), true);
  assert.equal(doc.els.length, 1);
  assert.equal(el.textContent, 'Missão');
  t.mock.timers.tick(TOAST_MS);
  assert.equal(el.classList.contains('hn-toast--show'), false);
  t.mock.timers.tick(TOAST_GAP_MS);
  assert.equal(el.textContent, 'Comentário');
  assert.equal(el.classList.contains('hn-toast--show'), true);
  t.mock.timers.tick(TOAST_MS);
  t.mock.timers.tick(TOAST_GAP_MS);
  assert.equal(el.classList.contains('hn-toast--show'), false);
});

test('showToast: sem documento ou sem mensagem não faz nada', () => {
  assert.equal(showToast('Olá!'), false); // sem document no Node
  assert.equal(showToast('Olá!', null), false);
  assert.equal(showToast('', fakeDoc()), false);
  assert.equal(showToast(null, fakeDoc()), false);
});