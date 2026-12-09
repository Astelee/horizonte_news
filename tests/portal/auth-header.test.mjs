// Testes do cabeçalho do portal: o botão Entrar/avatar atualiza ao logar
// ou deslogar na mesma página, sem recarregar (mesma causa do drawer).
// Rodar:  node --test tests/portal/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const authUi = fs.readFileSync(new URL('../../public/portal/js/auth-ui.js', import.meta.url), 'utf8');
const appJs = fs.readFileSync(new URL('../../public/portal/js/app.js', import.meta.url), 'utf8');

test('initHeader: escuta a conta sempre, sem porta de indício de sessão', () => {
  assert.match(authUi, /export async function initHeader\(\) \{/);
  // Nenhum retorno cedo por falta de hint: a página pode abrir deslogada
  // e o usuário entrar nela (popup do Google, sem recarregar).
  assert.equal(/hasSessionHint\(\)\) return/.test(authUi), false);
  assert.match(authUi, /await F\.onUserChange\(\(\) => refreshHeader\(\)\)/);
});

test('app.js: inicializa o cabeçalho em toda página, não só com sessão prévia', () => {
  assert.match(appJs, /import\('\.\/auth-ui\.js'\)\.then\(\(m\) => m\.initHeader\(\)\)/);
  assert.equal(/localStorage\.getItem\('hn:auth'\)/.test(appJs), false);
});

test('refreshHeader: deslogado mostra Entrar; logado mostra o avatar', () => {
  assert.match(authUi, /el\.href = '\/entrar'; el\.innerHTML = ICON_USER/);
  assert.match(authUi, /el\.href = '\/perfil'; el\.setAttribute\('aria-label', 'Minha conta'\)/);
  assert.match(authUi, /avatarHtml\(\{ level: buildProgress\(xp \|\| \{\}\)\.level/);
});
