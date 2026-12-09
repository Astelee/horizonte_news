import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Regressão: o Worker implementa /portal-feed.json, /portal-ranking.json,
// /sitemap.xml, /sitemap-news.xml, /materia/* e /v1/* (ver src/index.js e src/portal.js),
// mas o wrangler.toml não declarava nenhuma rota — e só /noticia/* chegava
// ao Worker em produção, porque era a única rota configurada no painel da
// Cloudflare. O resto caía no rewrite `**` -> /index.html do Firebase
// Hosting e voltava como HTML (o feed recebia HTML em vez de JSON e o XP do
// portal, que chama /v1/xp/*, falhava silenciosamente). Este teste garante
// que cada caminho implementado pelo Worker tem uma rota declarada aqui.
const TOML = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');

function declaredPatterns() {
  // O projeto não tem dependência de TOML; extrai só os patterns das rotas.
  return [...TOML.matchAll(/pattern\s*=\s*"([^"]+)"/g)].map((m) => m[1]);
}

const EXPECTED = [
  'horizontenews.app.br/noticia/*',
  // O curinga no fim é obrigatório: rota exata (sem *) não casa com URL que
  // tem query string — /portal-feed.json?tipo=videos caía no Firebase e
  // voltava HTML, enquanto /portal-feed.json sem query chegava ao Worker.
  'horizontenews.app.br/portal-feed.json*',
  'horizontenews.app.br/portal-ranking.json*',
  'horizontenews.app.br/sitemap.xml*',
  'horizontenews.app.br/sitemap-news.xml*',
  'horizontenews.app.br/materia/*',
  'horizontenews.app.br/v1/*',
  // Pré-render (Etapa 5): a home é só a raiz exata e as categorias são
  // /categoria/* — nada além disso vai para o Worker.
  'horizontenews.app.br/',
  'horizontenews.app.br/categoria/*',
];

test('wrangler.toml declara uma rota para cada caminho que o Worker implementa', () => {
  const patterns = declaredPatterns();
  assert.ok(patterns.length > 0, 'nenhuma rota declarada no wrangler.toml');
  for (const expected of EXPECTED) {
    assert.ok(
      patterns.includes(expected),
      `rota ausente no wrangler.toml: ${expected} (o caminho nunca chegaria ao Worker em produção)`,
    );
  }
});

test('todas as rotas usam a zona horizontenews.app.br', () => {
  const zones = [...TOML.matchAll(/zone_name\s*=\s*"([^"]+)"/g)].map((m) => m[1]);
  assert.ok(zones.length > 0, 'nenhum zone_name declarado no wrangler.toml');
  assert.ok(zones.every((z) => z === 'horizontenews.app.br'), `zone_name inesperado: ${zones.join(', ')}`);
  assert.equal(zones.length, declaredPatterns().length, 'toda rota precisa do seu zone_name');
});

test('nenhuma rota captura o resto do site (só a raiz exata vai ao Worker)', () => {
  const patterns = declaredPatterns();
  for (const forbidden of ['horizontenews.app.br', 'horizontenews.app.br/*']) {
    assert.ok(!patterns.includes(forbidden), `rota proibida no wrangler.toml: ${forbidden}`);
  }
  // A raiz exata é intencional (Etapa 5, pré-render da home): o Worker só
  // injeta head + lista de notícias no template do Hosting e, se o Firestore
  // falhar, devolve o template cru — a home nunca depende só do Worker.
  assert.ok(patterns.includes('horizontenews.app.br/'), 'a home precisa da rota da raiz exata');
});

test('workers_dev está ligado (o app publicado usa essa URL como BACKEND_URL)', () => {
  // Regressão 2026-12-09: o subdomínio estava desligado no painel e o push do app
  // passou a falhar com 404 (erro 1042 da Cloudflare); o XP do app via backend
  // também quebrou em silêncio. Sem esta linha no wrangler.toml, um deploy
  // futuro deixaria o subdomínio desligado de novo.
  assert.match(TOML, /workers_dev\s*=\s*true/, 'workers_dev = true é obrigatório no wrangler.toml');
});
