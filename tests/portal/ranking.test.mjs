// Testes do ranking público (Top 10 via Worker, sem login).
// Rodar:  TZ=America/Fortaleza node --test tests/portal/ranking.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fetchPublicRanking } from '../../public/portal/js/api.js';

const RANKING = { ranking: [
  { pos: 1, displayName: 'Ana', username: 'ana', level: 12, totalXp: 5000, photoUrl: '' },
  { pos: 2, displayName: '', username: 'bruno', level: null, totalXp: 4000, photoUrl: 'https://img.x/b.jpg' },
] };
const jsonRes = (body) => ({
  ok: true, headers: { get: () => 'application/json; charset=utf-8' }, json: async () => body,
});

test('fetchPublicRanking: devolve o Top 10 do Worker quando há JSON', async () => {
  const realFetch = globalThis.fetch;
  let seenUrl = '';
  globalThis.fetch = async (url) => { seenUrl = String(url); return jsonRes(RANKING); };
  try {
    assert.deepEqual(await fetchPublicRanking(), RANKING.ranking);
    assert.equal(seenUrl, '/portal-ranking.json');
  } finally { globalThis.fetch = realFetch; }
});

test('fetchPublicRanking: HTML (rota ausente), erro HTTP, corpo sem ranking e rede fora devolvem null', async () => {
  const realFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => ({ ok: true, headers: { get: () => 'text/html; charset=utf-8' }, json: async () => ({}) });
    assert.equal(await fetchPublicRanking(), null); // rota ainda não existe: volta o HTML do site
    globalThis.fetch = async () => ({ ok: false, status: 503, headers: { get: () => 'application/json' }, json: async () => ({ error: 'indisponivel' }) });
    assert.equal(await fetchPublicRanking(), null);
    globalThis.fetch = async () => jsonRes({ posts: [] });
    assert.equal(await fetchPublicRanking(), null);
    globalThis.fetch = async () => { throw new Error('offline'); };
    assert.equal(await fetchPublicRanking(), null);
  } finally { globalThis.fetch = realFetch; }
});

test('fetchPublicRanking: force=true busca de novo e grava no cache (botão Atualizar)', async () => {
  const realFetch = globalThis.fetch;
  const api = fs.readFileSync(new URL('../../public/portal/js/api.js', import.meta.url), 'utf8');
  assert.match(api, /fetchPublicRanking\(\{ force = false \} = \{\}\)/);
  assert.match(api, /if \(force\) \{/);
  assert.match(api, /cacheSet\('ranking-public', ranking\)/);
  let calls = 0;
  globalThis.fetch = async () => { calls++; return jsonRes(RANKING); };
  try {
    assert.deepEqual(await fetchPublicRanking({ force: true }), RANKING.ranking);
    assert.equal(calls, 1);
  } finally { globalThis.fetch = realFetch; }
});

test('auth-ui: /ranking usa o Top 10 público sem login; logado continua no Top 100', () => {
  const ui = fs.readFileSync(new URL('../../public/portal/js/auth-ui.js', import.meta.url), 'utf8');
  assert.match(ui, /import \{ fetchPublicRanking \} from '\.\/api\.js';/);
  assert.match(ui, /fetchPublicRanking\(\{ force: refresh \}\)/); // com cache, salvo no "Atualizar"
  assert.equal(ui.includes('<h2>Entre para ver o ranking</h2>'), false); // sem bloqueio de login
  assert.match(ui, /Top 10 — o mesmo ranking do aplicativo/);
  assert.match(ui, /Top 100 — o mesmo ranking do aplicativo/);
  assert.match(ui, /loadRanking\(\)/); // logado: Top 100 direto do Firestore, como antes
  assert.match(ui, /robots: path === '\/ranking' \? 'index,follow' : 'noindex,nofollow'/);
  const robots = fs.readFileSync(new URL('../../public/robots.txt', import.meta.url), 'utf8');
  assert.equal(robots.includes('Disallow: /ranking'), false);
});
