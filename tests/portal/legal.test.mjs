// Termos de Uso e Política de Privacidade: fonte única, páginas do site e links do app.
// Rodar:  node --test tests/portal/legal.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { LEGAL_DOCS } from '../../public/portal/js/legal-content.js';
import { PAGES } from '../../public/portal/js/pages.js';
import { legalPageHtml } from '../../public/portal/js/legal.js';

const read = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

test('documentos completos: 18 seções nos Termos e 28 na Política', () => {
  assert.equal(LEGAL_DOCS.termos.sections.length, 18);
  assert.equal(LEGAL_DOCS.privacidade.sections.length, 28);
  assert.equal(LEGAL_DOCS.termos.updatedISO, '2026-09-14');
  assert.equal(LEGAL_DOCS.termos.updated, '14 de setembro de 2026');
  assert.equal(LEGAL_DOCS.privacidade.updatedISO, '2026-12-12');
  assert.equal(LEGAL_DOCS.privacidade.updated, '12 de dezembro de 2026');
  for (const d of Object.values(LEGAL_DOCS)) {
    assert.equal(new Set(d.sections.map((s) => s.id)).size, d.sections.length, 'ids únicos');
    for (const s of d.sections) assert.ok(s.html.trim().length > 40, s.id);
  }
});

test('Política: contagem de visitantes do site, após Analytics', () => {
  const sections = LEGAL_DOCS.privacidade.sections;
  const idx = sections.findIndex((s) => s.id === 'visitantes-site');
  assert.ok(idx > 0, 'seção visitantes-site existe');
  assert.equal(sections[idx - 1].id, 'analytics');
  assert.equal(sections[idx].title, 'Contagem de visitantes do site');
  const html = sections[idx].html;
  for (const x of ['identificador anônimo de visitante', 'Não gravamos e-mail, nome, endereço IP',
    'exibidos apenas ao administrador do portal', 'A contagem é aproximada']) assert.ok(html.includes(x), x);
});

test('cláusulas-chave preservadas', () => {
  const t = JSON.stringify(LEGAL_DOCS.termos);
  for (const x of ['16 (dezesseis) anos ou mais', 'Google Play Billing', 'Configurações → Excluir minha conta',
    'irreversível', 'foro da comarca de', 'Lei nº 9.610/1998', 'Lei nº 13.709/2018']) assert.ok(t.includes(x), x);
  const p = JSON.stringify(LEGAL_DOCS.privacidade);
  for (const x of ['não vende', 'Firebase Crashlytics', 'Google AdMob', 'Direitos dos usuários previstos na LGPD',
    'não coleta localização', 'diego.magno321@gmail.com']) assert.ok(p.includes(x), x);
});

test('índice e destaques apontam para seções existentes', () => {
  for (const key of ['termos', 'privacidade']) {
    const d = LEGAL_DOCS[key];
    const html = legalPageHtml(key);
    const ids = new Set(d.sections.map((s) => s.id));
    for (const h of d.highlights) assert.ok(ids.has(h.id), `${key}: destaque ${h.id}`);
    for (const s of d.sections) {
      assert.ok(html.includes(`href="#${s.id}"`), `${key}: índice ${s.id}`);
      assert.ok(html.includes(`id="${s.id}"`), `${key}: seção ${s.id}`);
    }
    assert.ok(html.includes('Última atualização'));
    assert.ok(html.includes('href="/" data-link'), 'voltar ao início');
    assert.equal((html.match(/<h1/g) || []).length, 1);
  }
});

test('/termos e /privacidade usam o layout legal (sem segunda cópia do texto)', () => {
  for (const k of ['termos', 'privacidade']) {
    assert.equal(PAGES[k].layout, 'legal');
    assert.equal(PAGES[k].html, undefined);
  }
  assert.match(read('public/portal/js/app.js'), /layout === 'legal'/);
});

test('rodapé do site e links internos', () => {
  const html = read('public/index.html');
  assert.match(html, /<footer class="ftr">[\s\S]*href="\/termos"[\s\S]*href="\/privacidade"[\s\S]*<\/footer>/);
  assert.match(read('cloudflare/horizonte-worker/src/portal.js'), /'privacidade', 'termos'/);
});

test('app: sem GitHub Pages para Termos/Privacidade, navegador interno e domínio oficial', () => {
  const cfg = read('lib/config/app_links_config.dart');
  assert.match(cfg, /termosPath = '\/termos'/);
  assert.match(cfg, /privacidadePath = '\/privacidade'/);
  const br = read('lib/services/in_app_browser.dart');
  assert.match(br, /LaunchMode\.inAppBrowserView/);
  for (const f of ['register_screen', 'settings_screen', 'premium_screen', 'login_screen']) {
    const src = read(`lib/screens/${f}.dart`);
    assert.ok(!/github\.io\/(horizonte_termos|horizonte-news-privacy)/.test(src), f);
    assert.match(src, /InAppBrowser/, f);
    assert.ok(!/LaunchMode\.externalApplication/.test(src) || f === 'premium_screen', f);
  }
  // Os links do app só valem se o App Link não capturar /termos nem /privacidade.
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  assert.ok(!/pathPrefix="\/(termos|privacidade)"/.test(manifest));
});