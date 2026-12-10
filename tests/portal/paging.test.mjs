// Testes da paginação "Carregar mais" (bug B1 da auditoria + cursor do Worker).
// O botão sumia só quando a página voltava com menos que o tamanho cheio:
// com o total em múltiplo exato de 12, a última página cheia mantinha o botão
// e exigia um clique extra vazio. Agora o portal pede um item a mais (peek):
// sem o item extra, a página era a última. E o Worker ignorava o cursor
// `before` (queryRecent descartava a opção), repetindo as notícias do topo —
// corrigido junto em firestore.js (teste em test/firestore.test.js).
// Rodar:  TZ=America/Fortaleza node --test tests/portal/paging.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextPage, loadMore } from '../../public/portal/js/paging.js';
import { CONFIG } from '../../public/portal/js/config.js';

const pageSize = CONFIG.pageSize; // 12
const items = (n, from = 0) => Array.from({ length: n }, (_, i) => ({ id: `p${from + i}` }));

test('nextPage: página exata (12 de 12) não tem mais; 13 tem o item extra', () => {
  assert.deepEqual(nextPage(items(12)), { page: items(12), hasMore: false });
  const r = nextPage(items(13));
  assert.equal(r.page.length, 12);
  assert.equal(r.hasMore, true);
  assert.equal(r.page[11].id, 'p11'); // o 13º (peek) não é exibido
});

test('nextPage: página parcial e vazia não têm mais; respeita pageSize informado', () => {
  assert.deepEqual(nextPage(items(5)).hasMore, false);
  assert.deepEqual(nextPage([]), { page: [], hasMore: false });
  assert.deepEqual(nextPage(null), { page: [], hasMore: false });
  assert.equal(nextPage(items(4), 3).hasMore, true);
  assert.equal(nextPage(items(3), 3).hasMore, false);
});

// ── loadMore com DOM mínimo (o módulo não depende do document) ──────────────
function stubBtn() {
  const btn = { disabled: false, textContent: 'Carregar mais', removed: false, _h: null,
    addEventListener(_t, fn) { btn._h = fn; }, remove() { btn.removed = true; } };
  return btn;
}
function stubList() {
  return { html: '', insertAdjacentHTML(_pos, s) { this.html += s; } };
}
const render = (p) => `<i>${p.id}</i>`;

test('loadMore: página exata some com o botão já no clique (sem clique vazio)', async () => {
  const btn = stubBtn(), list = stubList();
  let askedLimit = 0;
  loadMore(btn, list, async (limit) => { askedLimit = limit; return items(12); }, render);
  await btn._h();
  assert.equal(askedLimit, pageSize + 1); // pede o peek
  assert.equal(list.html, items(12).map(render).join(''));
  assert.equal(btn.removed, true);
});

test('loadMore: página cheia com peek mantém o botão; última parcial remove', async () => {
  const btn = stubBtn(), list = stubList();
  let call = 0;
  loadMore(btn, list, async () => (++call === 1 ? items(13) : items(5, 12)), render);
  await btn._h();
  assert.equal(list.html, items(12).map(render).join('')); // só 12, sem o peek
  assert.equal(btn.removed, false);
  assert.equal(btn.disabled, false);
  assert.equal(btn.textContent, 'Carregar mais');
  await btn._h();
  assert.equal(btn.removed, true);
  assert.ok(list.html.endsWith(items(5, 12).map(render).join('')));
});

test('loadMore: erro restaura o botão para tentar de novo', async () => {
  const btn = stubBtn(), list = stubList();
  loadMore(btn, list, async () => { throw new Error('rede'); }, render);
  await btn._h();
  assert.equal(btn.removed, false);
  assert.equal(btn.disabled, false);
  assert.equal(btn.textContent, 'Tentar novamente');
  assert.equal(list.html, '');
});
