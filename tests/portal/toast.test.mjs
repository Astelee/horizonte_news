// Testes do toast compartilhado do portal (toast.js).
// Rodar:  node --test tests/portal/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { showToast } from '../../public/portal/js/toast.js';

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

test('showToast: cria o elemento uma vez, mostra a mensagem e reutiliza', () => {
  const doc = fakeDoc();
  assert.equal(showToast('Olá!', doc), true);
  assert.equal(doc.els.length, 1);
  const el = doc.els[0];
  assert.equal(el.className, 'hn-toast');
  assert.equal(el.textContent, 'Olá!');
  assert.equal(el.attrs.role, 'status');
  assert.equal(el.classList.contains('hn-toast--show'), true);
  clearTimeout(el._t);
  // Segunda chamada: mesmo elemento, texto novo.
  assert.equal(showToast('De novo', doc), true);
  assert.equal(doc.els.length, 1);
  assert.equal(doc.els[0], el);
  assert.equal(el.textContent, 'De novo');
  clearTimeout(el._t);
});

test('showToast: sem documento ou sem mensagem não faz nada', () => {
  assert.equal(showToast('Olá!'), false); // sem document no Node
  assert.equal(showToast('Olá!', null), false);
  assert.equal(showToast('', fakeDoc()), false);
  assert.equal(showToast(null, fakeDoc()), false);
});
