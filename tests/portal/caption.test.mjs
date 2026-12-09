// Testes da legenda da foto de capa (`capaLegenda`) no portal.
// Rodar:  TZ=America/Fortaleza node --test tests/portal/caption.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { toPost } from '../../public/portal/js/api.js';
import { coverFigure } from '../../public/portal/js/render.js';

test('toPost: capaLegenda vira caption aparada; ausente ou só espaços = string vazia', () => {
  assert.equal(toPost({ id: 'x', titulo: 'T', capaLegenda: '  Legenda aqui  ' }).caption, 'Legenda aqui');
  assert.equal(toPost({ id: 'x', titulo: 'T' }).caption, '');
  assert.equal(toPost({ id: 'x', titulo: 'T', capaLegenda: '   ' }).caption, '');
});

test('coverFigure: sem capa, vazio; com capa, figure; com legenda, figcaption escapado', () => {
  assert.equal(coverFigure({ cover: '', caption: 'L' }), '');
  const sem = coverFigure({ cover: 'https://x/capa.jpg', title: 'T', caption: '' });
  assert.match(sem, /^<figure class="cover"><img /);
  assert.equal(sem.includes('<figcaption>'), false);
  const com = coverFigure({ cover: 'https://x/capa.jpg', title: 'T', caption: 'Foto <b>da</b> obra & festa' });
  assert.match(com, /<figcaption>Foto &lt;b&gt;da&lt;\/b&gt; obra &amp; festa<\/figcaption><\/figure>$/);
});

test('coverFigure: respeita coverRatio com os mesmos limites da matéria (0.8–2)', () => {
  assert.match(coverFigure({ cover: 'https://x/c.jpg', title: 'T', coverRatio: 5 }), /aspect-ratio:2/);
  assert.match(coverFigure({ cover: 'https://x/c.jpg', title: 'T', coverRatio: 0.2 }), /aspect-ratio:0.8/);
  assert.equal(coverFigure({ cover: 'https://x/c.jpg', title: 'T', coverRatio: null }).includes('aspect-ratio'), false);
});

test('viewPost usa coverFigure e o CSS tem o estilo da legenda', () => {
  const app = fs.readFileSync(new URL('../../public/portal/js/app.js', import.meta.url), 'utf8');
  assert.match(app, /: coverFigure\(p\);/);
  assert.equal(app.includes('<figure class="cover">${picture('), false);
  const css = fs.readFileSync(new URL('../../public/portal/css/portal.css', import.meta.url), 'utf8');
  assert.match(css, /\.cover figcaption\{[^}]*color:var\(--mute\)/);
});
