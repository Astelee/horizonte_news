// Cabeçalhos de segurança: CSP + HSTS iguais no Hosting (firebase.json) e no
// Worker (util.js), e scripts do portal com versionamento (?v=) contra o cache
// de 4h do navegador. A CSP do portal não libera 'unsafe-inline' em script-src
// porque o portal não tem scripts inline (só módulos de mesma origem + SDK do
// Firebase no gstatic + gtag opcional + SDK OneSignal no cdn.onesignal.com e
// api.onesignal.com em connect-src); style-src precisa de 'unsafe-inline'
// porque o JS gera atributos style="..." (avatar, barra de XP, nome, pets).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const firebaseJson = JSON.parse(fs.readFileSync(new URL('../../firebase.json', import.meta.url), 'utf8'));
const utilSrc = fs.readFileSync(new URL('../../cloudflare/horizonte-worker/src/util.js', import.meta.url), 'utf8');
const portalSrc = fs.readFileSync(new URL('../../cloudflare/horizonte-worker/src/portal.js', import.meta.url), 'utf8');
const shareSrc = fs.readFileSync(new URL('../../cloudflare/horizonte-worker/src/share.js', import.meta.url), 'utf8');
const indexHtml = fs.readFileSync(new URL('../../public/index.html', import.meta.url), 'utf8');

const hostingHeaders = firebaseJson.hosting.headers.find((h) => h.source === '**').headers;
const byKey = (k) => hostingHeaders.find((h) => h.key === k)?.value;

function cspFromUtil(name) {
  const m = new RegExp(`export const ${name} = '((?:\\\\'|[^'])*)';`).exec(utilSrc);
  assert.ok(m, `${name} não encontrado em util.js`);
  return m[1].replace(/\\'/g, "'");
}

test('firebase.json (**) tem HSTS e a CSP do portal', () => {
  assert.equal(byKey('Strict-Transport-Security'), 'max-age=31536000');
  const csp = byKey('Content-Security-Policy');
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /script-src 'self' https:\/\/www\.gstatic\.com https:\/\/apis\.google\.com https:\/\/www\.googletagmanager\.com https:\/\/cdn\.onesignal\.com/);
  assert.match(csp, /connect-src 'self' https:\/\/firestore\.googleapis\.com https:\/\/identitytoolkit\.googleapis\.com https:\/\/securetoken\.googleapis\.com https:\/\/www\.google-analytics\.com https:\/\/\*\.firebaseapp\.com https:\/\/api\.onesignal\.com/);
  assert.match(csp, /style-src 'self' 'unsafe-inline'/);
  assert.match(csp, /frame-ancestors 'self'/);
  assert.match(csp, /upgrade-insecure-requests/);
});

test('CSP do firebase.json é idêntica à CSP_PORTAL do Worker (sem divergência)', () => {
  assert.equal(byKey('Content-Security-Policy'), cspFromUtil('CSP_PORTAL'));
});

test('CSP frame-src libera o iframe de ajuda do Firebase Auth (login com Google)', () => {
  // 2026-12-11: o SDK do Firebase lê o resultado do login com Google num
  // iframe oculto (__/auth/iframe) carregado na página de retorno. Com
  // frame-src só com YouTube, o navegador recusava o iframe e o
  // getRedirectResult falhava com auth/internal-error — no popup (o iframe
  // é aberto antes da janela) e no redirecionamento (na leitura do
  // resultado). 'self' cobre o authDomain do próprio domínio; o
  // firebaseapp.com fica para páginas em cache que ainda usam o antigo.
  const csp = byKey('Content-Security-Policy');
  assert.match(csp, /frame-src 'self' https:\/\/\*\.firebaseapp\.com https:\/\/content\.googleapis\.com https:\/\/www\.youtube\.com https:\/\/www\.youtube-nocookie\.com/);
  assert.match(cspFromUtil('CSP_PORTAL'), /frame-src 'self' https:\/\/\*\.firebaseapp\.com https:\/\/content\.googleapis\.com https:\/\/www\.youtube\.com https:\/\/www\.youtube-nocookie\.com/);
});

test('Worker usa as constantes: portal CSP_PORTAL, share CSP_SHARE com unsafe-inline', () => {
  assert.match(portalSrc, /import \{[^}]*CSP_PORTAL[^}]*\} from '\.\/util\.js'/);
  assert.match(portalSrc, /'content-security-policy': CSP_PORTAL/);
  assert.match(shareSrc, /import \{[^}]*CSP_SHARE[^}]*\} from '\.\/util\.js'/);
  assert.match(shareSrc, /'content-security-policy': CSP_SHARE/);
  assert.match(cspFromUtil('CSP_SHARE'), /script-src 'self' 'unsafe-inline'/);
  assert.equal(cspFromUtil('CSP_SHARE').includes('www.gstatic.com'), false);
});

test('CSP libera o Google Fonts (Roboto do app) no Hosting e no Worker', () => {
  const csp = byKey('Content-Security-Policy');
  assert.match(csp, /font-src 'self' https:\/\/fonts\.googleapis\.com https:\/\/fonts\.gstatic\.com/);
  assert.match(csp, /style-src 'self' 'unsafe-inline' https:\/\/fonts\.googleapis\.com/);
  assert.match(indexHtml, /fonts\.googleapis\.com\/css2\?family=Roboto:wght@400;500;700;800;900/);
  assert.match(indexHtml, /fonts\.gstatic\.com/);
});

test('index.html não tem script inline e os módulos do portal têm ?v= (cache)', () => {
  assert.equal(/<script(?![^>]*src=)/.test(indexHtml), false);
  const scripts = [...indexHtml.matchAll(/<script type="module" src="([^"]+)"><\/script>/g)].map((m) => m[1]);
  assert.deepEqual(scripts, ['/portal/js/app.js?v=20261209', '/portal/js/drawer.js?v=20261209']);
});

test('CSP libera o loader do gapi (apis.google.com): sem ele o getRedirectResult falha com auth/internal-error', () => {
  // 2026-12-11: o SDK do Firebase Auth injeta https://apis.google.com/js/api.js
  // na página (e o handler /__/auth/handler usa o mesmo) para abrir o iframe
  // auxiliar. Fora do script-src, o script é bloqueado ("Unable to load
  // external scripts" -> auth/internal-error) e o handler fica em branco.
  assert.match(byKey('Content-Security-Policy'), /script-src [^;]*https:\/\/apis\.google\.com/);
  assert.match(cspFromUtil('CSP_PORTAL'), /script-src [^;]*https:\/\/apis\.google\.com/);
});
