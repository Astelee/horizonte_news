// Fale Conosco do site = tela do app (lib/screens/contact_screen.dart).
// Rodar:  node --test tests/portal/contato.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PAGES } from '../../public/portal/js/pages.js';
import { CONFIG } from '../../public/portal/js/config.js';

const pg = PAGES.contato;
const appJs = fs.readFileSync(new URL('../../public/portal/js/app.js', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../../public/portal/css/portal.css', import.meta.url), 'utf8');

test('contato: mesmos blocos e textos da tela do app', () => {
  assert.equal(pg.title, 'Fale Conosco');
  assert.equal(pg.layout, 'contact');
  for (const t of ['HORIZONTE NEWS', 'Fale<br>Conosco', 'Você faz parte do jornalismo',
    'Fale diretamente com nossa redação pelo site ou anuncie sua marca conosco via WhatsApp.',
    'CANAIS OFICIAIS', 'SITE OFICIAL', 'Fale Conosco Oficial',
    'E-mail e telefone de contato oficial da redação',
    'Instagram Oficial', 'Acompanhe as notícias em tempo real e mande DM', '@HORIZONTENEWS',
    'E-mail Comercial', 'Parcerias, publicidade e contato institucional', 'COMERCIAL',
    'ANUNCIE CONOSCO', 'Leve sua marca<br>até Horizonte', 'Chamar no WhatsApp']) {
    assert.ok(pg.html.includes(t), t);
  }
});

test('contato: links iguais aos do app e sem Atendimento', () => {
  for (const u of [CONFIG.contact.siteOficial, CONFIG.contact.instagram, `mailto:${CONFIG.contact.email}`, CONFIG.contact.whatsappAds]) {
    assert.ok(pg.html.includes(`href="${u}"`), u);
  }
  assert.equal(CONFIG.contact.siteOficial, 'https://astelee.github.io/horizonte_site/#contato');
  assert.equal(/atendimento|Conversar com a equipe/i.test(pg.html), false);
});

test('contato: roteador usa o layout próprio e o CSS existe', () => {
  assert.match(appJs, /pg\.layout === 'contact'/);
  for (const sel of ['.ct-hero', '.ct-call', '.ct-sec', '.ct-official', '.ct-card', '.ct-promo']) {
    assert.ok(css.includes(sel), sel);
  }
});