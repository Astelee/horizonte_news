// Paridade da home com o app (home_screen.dart): 3 destaques no carrossel,
// o resto em "Últimas notícias" na ordem do feed, título de seção com linha
// laranja animada e nome "HORIZONTE NEWS" em uma linha.
// Rodar:  node --test tests/portal/home-paridade.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const appJs = fs.readFileSync(new URL('../../public/portal/js/app.js', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../../public/portal/css/portal.css', import.meta.url), 'utf8');

test('home: 3 destaques e o resto vai todo para "Últimas notícias" (como o app)', () => {
  assert.match(appJs, /const hero = feed\.slice\(0, 3\), rest = feed\.slice\(3\);/);
  // Sem linhas laterais: as notícias 4+ não podem sumir da lista.
  assert.equal(appJs.includes('hero__side'), false);
  assert.equal(appJs.includes('feed.slice(5, 8)'), false);
  assert.match(appJs, /sectionHead\('Últimas notícias'\)/);
});

test('título de seção: barra laranja + caixa alta + linha animada para a direita', () => {
  assert.match(css, /\.sec-head::before\{[^}]*width:3px;height:18px/);
  assert.match(css, /\.sec-head h2\{[^}]*text-transform:uppercase/);
  assert.match(css, /\.sec-head::after\{[^}]*flex:1[^}]*animation:sec-line 3\.2s linear infinite/);
  assert.match(css, /@keyframes sec-line\{from\{background-position:100% 0\}to\{background-position:0 0\}\}/);
  assert.match(css, /prefers-reduced-motion: reduce\)\{\.sec-head::after\{animation:none/);
});

test('nome: HORIZONTE (negrito) + NEWS (fino, branco) na mesma linha; duas linhas só em telas muito estreitas', () => {
  assert.match(css, /@media \(min-width:381px\)\{[^}]*\.brand b\{[^}]*font-weight:900[^}]*white-space:nowrap/);
  assert.match(css, /\.brand b span\{display:inline;[^}]*font-weight:300/);
});