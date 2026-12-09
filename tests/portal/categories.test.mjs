// Testes das categorias gerenciáveis do portal (coleção `categories`).
// Rodar:  TZ=America/Fortaleza node --test tests/portal/categories.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG, getCategories, setCategories, categoryBySlug, categoryByName } from '../../public/portal/js/config.js';
import { normalizeCategories, fetchCategories } from '../../public/portal/js/api.js';

const FALLBACK = CONFIG.categories;

test('config: lista inicial é o fallback; categoryBySlug/categoryByName leem a lista atual', () => {
  assert.deepEqual(getCategories(), FALLBACK);
  assert.equal(categoryBySlug('pacajus').name, 'Pacajus');
  assert.equal(categoryByName('Ceará').slug, 'ceara');
  assert.equal(categoryBySlug('inexistente'), undefined);
  assert.equal(categoryByName('Inexistente'), undefined);
});

test('config: setCategories substitui a lista e é ignorado quando vazia ou inválida', () => {
  try {
    const dynamic = [{ name: 'Fortaleza', slug: 'fortaleza' }, { name: 'Política', slug: 'politica' }];
    assert.deepEqual(setCategories(dynamic), dynamic);
    assert.deepEqual(getCategories(), dynamic);
    assert.equal(categoryBySlug('fortaleza').name, 'Fortaleza');
    assert.equal(categoryByName('Política').slug, 'politica');
    assert.equal(categoryBySlug('horizonte'), undefined); // lista substituída, não somada
    assert.deepEqual(setCategories([]), dynamic); // vazia: mantém a atual
    assert.deepEqual(setCategories('não-é-lista'), dynamic);
    assert.deepEqual(setCategories(null), dynamic);
  } finally {
    setCategories(FALLBACK); // restaura para os outros testes
  }
  assert.deepEqual(getCategories(), FALLBACK);
});

test('normalizeCategories: ordena por order, ignora inativo e inválido, usa o id como slug', () => {
  assert.deepEqual(normalizeCategories([
    { id: 'b', name: 'B', slug: 'b', order: 2, active: true },
    { id: 'a', name: 'A', order: 1, active: true },           // slug vem do id
    { id: 'c', name: 'C', slug: 'c', active: false },          // inativo fora
    { id: 'd', name: '', slug: 'd' },                          // sem nome fora
    { id: 'Slug Inválido', name: 'E', slug: 'Também Inválido!' }, // slug e id inválidos fora
    { id: 'f', name: 'F', slug: 'f' },                         // sem order: vai para o fim
  ]), [{ name: 'A', slug: 'a' }, { name: 'B', slug: 'b' }, { name: 'F', slug: 'f' }]);
  assert.deepEqual(normalizeCategories(null), []);
  assert.deepEqual(normalizeCategories([]), []);
});

function restDoc(id, fields) {
  return { name: `projects/horizontenews-6b48f/databases/(default)/documents/categories/${id}`, fields };
}
const str = (s) => ({ stringValue: s });
const num = (n) => ({ integerValue: String(n) });
const bool = (b) => ({ booleanValue: b });

test('fetchCategories: lê a coleção via REST e devolve a lista normalizada e ordenada', async () => {
  const realFetch = globalThis.fetch;
  let seenUrl = '';
  globalThis.fetch = async (url) => {
    seenUrl = String(url);
    return {
      status: 200, ok: true,
      json: async () => ({
        documents: [
          restDoc('politica', { name: str('Política'), slug: str('politica'), order: num(12), active: bool(true) }),
          restDoc('fortaleza', { name: str('Fortaleza'), slug: str('fortaleza'), order: num(11), active: bool(true) }),
          restDoc('velha', { name: str('Velha'), slug: str('velha'), order: num(1), active: bool(false) }),
        ],
      }),
    };
  };
  try {
    assert.deepEqual(await fetchCategories(), [
      { name: 'Fortaleza', slug: 'fortaleza' },
      { name: 'Política', slug: 'politica' },
    ]);
    assert.match(seenUrl, /\/categories\?pageSize=100/);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('fetchCategories: lista vazia ou 404 devolve null (quem chamou usa o fallback)', async () => {
  const realFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => ({ status: 200, ok: true, json: async () => ({ documents: [] }) });
    assert.equal(await fetchCategories(), null);
    globalThis.fetch = async () => ({ status: 404, ok: false, json: async () => ({}) });
    assert.equal(await fetchCategories(), null);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('fetchCategories: rede fora do ar devolve null, sem quebrar a página', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('offline'); };
  try {
    assert.equal(await fetchCategories(), null);
  } finally {
    globalThis.fetch = realFetch;
  }
});
