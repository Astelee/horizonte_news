// Testes da identidade visual compartilhada (Etapa 1 — paridade site↔app).
// O padrão espelha lib/config/app_colors.dart e lib/config/app_theme.dart:
// preto absoluto + laranja #FF6B00, gradientes, bordas luminosas, pódio com
// medalhas. Cobre também a compatibilidade do pré-render: o Worker
// (cloudflare/horizonte-worker/src/portal.js) e o cliente (render.js) usam
// as mesmas classes — nenhuma classe nova pode ser exigida pela marcação
// que o Worker injeta no HTML.
// Rodar:  node --test tests/portal/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const css = fs.readFileSync(new URL('../../public/portal/css/portal.css', import.meta.url), 'utf8');
const html = fs.readFileSync(new URL('../../public/index.html', import.meta.url), 'utf8');
const worker = fs.readFileSync(new URL('../../cloudflare/horizonte-worker/src/portal.js', import.meta.url), 'utf8');

test('tokens espelham AppColors do app (preto + laranja)', () => {
  for (const [token, value] of [
    ['--or', '#ff6b00'], ['--or-l', '#ff8c3a'], ['--or-d', '#cc4400'],
    ['--bg', '#000'], ['--card', '#0f0f0f'], ['--surface', '#141414'],
    ['--elev', '#1a1a1a'], ['--line', '#222'],
  ]) assert.ok(css.includes(`${token}:${value}`), `${token}:${value}`);
  // Raios do app: painéis 20px, telhas 14px; gradiente de marca.
  assert.ok(css.includes('--r-lg:20px'), '--r-lg');
  assert.ok(css.includes('--r-tile:14px'), '--r-tile');
  assert.match(css, /--grad-brand:linear-gradient\(90deg,var\(--or\),var\(--or-l\)\)/);
  assert.ok(css.includes('AUDITORIA_PARIDADE_2026-12-09.md'), 'fonte documentada no CSS');
});

test('cabeçalho: logo com brilho pulsante e "Horizonte" em gradiente', () => {
  assert.match(css, /@keyframes brand-glow/);
  assert.match(css, /\.brand img\{[^}]*animation:brand-glow 2\.6s ease-in-out infinite alternate/);
  // Mesmo ShaderMask do título do drawer do app: #FF6D00 → #FFB74D → #FF6D00.
  assert.match(css, /--grad-text:linear-gradient\(90deg,#ff6d00,#ffb74d,#ff6d00\)/);
  assert.match(css, /\.brand b\{[^}]*background:var\(--grad-text\)[^}]*-webkit-background-clip:text/);
  assert.match(css, /\.brand b span\{[^}]*-webkit-text-fill-color:var\(--or\)/);
  assert.match(css, /\.drawer__title\{[^}]*background:var\(--grad-text\)/);
  assert.match(css, /\.hn-grad-text\{[^}]*background:var\(--grad-text\)/);
});

test('navegação: categoria ativa vira pílula com o laranja vivo do botão Buscar', () => {
  // Mesmo gradiente sólido do botão (.btn / --grad-brand), não o translúcido
  // anterior — sobre o fundo preto ele lia-se como marrom escuro.
  assert.match(css, /\.catnav a\[aria-current\]\{[^}]*border-radius:999px[^}]*background:var\(--grad-brand\)/);
  // Fade nas bordas só no celular (onde a nav rola na horizontal).
  assert.match(css, /@media \(max-width:1023px\)\{\s*\/\* Fade nas bordas[^}]*\.catnav ul\{[^}]*mask-image:linear-gradient\(90deg,transparent,#000 24px/);
});

test('drawer: brasas, borda direita luminosa e entrada escalonada', () => {
  assert.match(css, /\.drawer__panel\{[^}]*radial-gradient\(circle at 20% 10%,rgba\(255,107,0,\.14\)/);
  assert.match(css, /\.drawer__panel\{[^}]*animation:edge-glow 3s ease-in-out infinite alternate/);
  assert.match(css, /@keyframes edge-glow/);
  // Borda direita laranja (não cinza): a barra de rolagem fina e escura não
  // pode cobrir o brilho da borda.
  assert.match(css, /\.drawer__panel\{[^}]*border-right:1px solid rgba\(255,107,0,\.45\)/);
  assert.match(css, /\.drawer__panel\{[^}]*scrollbar-width:thin;scrollbar-color:rgba\(255,107,0,\.45\) transparent/);
  assert.match(css, /\.drawer__panel::-webkit-scrollbar\{width:6px\}/);
  assert.match(css, /\.drawer__panel::-webkit-scrollbar-thumb\{background:rgba\(255,107,0,\.45\);border-radius:999px\}/);
  assert.match(css, /@keyframes drawer-in\{from\{opacity:0;transform:translateX\(-8px\)\}to\{opacity:1;transform:none\}\}/);
  assert.match(css, /\.drawer\.open \.drawer__item\{animation:drawer-in \.3s ease both\}/);
  assert.match(css, /\.drawer\.open nav li:nth-child\(7\) \.drawer__item\{animation-delay:\.39s\}/);
});

test('cartões: zoom da imagem, elevação, overlay e selo em gradiente', () => {
  assert.match(css, /\.card__img img,\.row__img img\{transition:transform \.35s ease\}/);
  assert.match(css, /\.card:hover \.card__img img,\.row:hover \.row__img img\{transform:scale\(1\.1\)\}/);
  assert.match(css, /\.card:hover\{[^}]*transform:translateY\(-2px\)/);
  assert.match(css, /\.row:hover\{[^}]*transform:translateY\(-2px\)/);
  // cardOverlay do app: transparente → rgba(0,0,0,.5) na base da imagem.
  assert.match(css, /\.card__img::after\{[^}]*background:linear-gradient\(to bottom,transparent,rgba\(0,0,0,\.5\)\)/);
  assert.match(css, /\.play\{[^}]*z-index:1\}/); // selo de vídeo acima do overlay
  assert.match(css, /\.badge\{[^}]*background:linear-gradient\(90deg,rgba\(255,107,0,\.32\),rgba\(255,107,0,\.14\)\)/);
  assert.match(css, /\.card h3\{[^}]*-webkit-line-clamp:3/);
  assert.match(css, /\.card p\{[^}]*-webkit-line-clamp:2/);
  assert.match(css, /\.btn:active\{transform:scale\(\.98\)\}/);
});

test('"Mais acessadas": Top 3 com as medalhas do pódio do app', () => {
  assert.match(css, /\.rank-list li:nth-child\(1\) \.rank\{[^}]*#ffd700/);
  assert.match(css, /\.rank-list li:nth-child\(2\) \.rank\{[^}]*#b0bec5/);
  assert.match(css, /\.rank-list li:nth-child\(3\) \.rank\{[^}]*#cd7f32/);
});

test('pré-render: todas as classes que o Worker injeta existem no CSS', () => {
  // Classes emitidas por listRow/listCard/renderPostPage/renderHomePage/
  // renderCategoryPage em cloudflare/horizonte-worker/src/portal.js.
  const emitted = ['row', 'row__img', 'row__body', 'card', 'card__img', 'card__body',
    'badge', 'meta', 'wrap', 'narrow', 'article', 'article__title', 'article__sub',
    'byline', 'cover', 'prose', 'page-title', 'list', 'empty', 'block', 'sec-head',
    'rank-list', 'crumbs', 'grid', 'grid--3', 'btn'];
  for (const cls of emitted) assert.ok(css.includes(`.${cls}`), `.${cls} no portal.css`);
  // O Worker de fato emite essas marcações (o teste trava se a fonte mudar).
  for (const frag of ['class="row"', 'class="card"', 'class="article"', 'class="rank-list"', 'class="wrap"']) {
    assert.ok(worker.includes(frag), `portal.js emite ${frag}`);
  }
});

test('index.html: CSS versionado (?v=) e só um script externo (OneSignal), nenhum inline', () => {
  assert.ok(html.includes('<link rel="stylesheet" href="/portal/css/portal.css?v=20261209">'));
  const scripts = [...html.matchAll(/<script[^>]*>/g)].map((m) => m[0]);
  assert.deepEqual(scripts, [
    '<script src="https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js" defer>',
    '<script type="module" src="/portal/js/app.js?v=20261209">',
    '<script type="module" src="/portal/js/drawer.js?v=20261209">',
  ]);
  assert.equal(html.includes('<script>'), false); // nada de JS inline (CSP)
});
