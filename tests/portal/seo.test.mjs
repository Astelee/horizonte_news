// Testes do SEO estático do portal (home sem JavaScript) e da hidratação.
// Rodar:  TZ=America/Fortaleza node --test tests/portal/seo.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../../public/index.html', import.meta.url), 'utf8');
const appJs = fs.readFileSync(new URL('../../public/portal/js/app.js', import.meta.url), 'utf8');

test('index.html: tags do Twitter da home (título, descrição e imagem)', () => {
  // Auditoria §2.2/Etapa 5: o HTML estático tinha só twitter:card. Sem essas
  // tags, a prévia da home no X/Telegram fica sem título nem imagem quando o
  // robô não executa JavaScript. O Worker remove e reinjeta as tags nas
  // páginas pré-renderizadas (stripHead), então não há duplicação.
  assert.match(html, /<meta name="twitter:card" content="summary_large_image">/);
  assert.match(html, /<meta name="twitter:title" content="Horizonte News">/);
  assert.match(html, /<meta name="twitter:description" content="Notícias de Horizonte, Pacajus, Itaitinga, Chorozinho e Ceará\.">/);
  assert.match(html, /<meta name="twitter:image" content="https:\/\/horizontenews\.app\.br\/noticia\/icon\.png">/);
  assert.match(html, /<meta property="og:image" content="https:\/\/horizontenews\.app\.br\/noticia\/icon\.png">/);
});

test('app.js: setMeta remove o JSON-LD do Worker antes de injetar o seu', () => {
  // A home e a categoria pré-renderizadas trazem <script id="jsonld"> do
  // Worker; ao hidratar, o cliente precisa remover esse bloco antes de
  // injetar o dele — senão ficam dois blocos (WebSite/BreadcrumbList).
  assert.match(appJs, /document\.getElementById\('jsonld'\)/);
  assert.match(appJs, /if \(s\) s\.remove\(\);/);
});
