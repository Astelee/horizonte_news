import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/index.js';

function make() {
  const origin = [];
  const shared = [];
  const app = createApp({
    env: {}, verifyIdToken: async () => ({}), notify: {}, billing: {},
    share: async (req, id) => { shared.push(id); return new Response('share', { status: 200 }); },
    passthrough: async (req) => { origin.push(new URL(req.url).pathname); return new Response('arquivo', { status: 200 }); },
  });
  return { app, origin, shared };
}

test('/noticia/icon.png vai para o Hosting (logo do portal), não para a página de compartilhamento', async () => {
  const { app, origin, shared } = make();
  for (const f of ['icon.png', 'logo.webp', 'favicon.ico', 'x.svg']) {
    const res = await app(new Request(`https://horizontenews.app.br/noticia/${f}`));
    assert.equal(await res.text(), 'arquivo', f);
  }
  assert.equal(origin.length, 4); assert.equal(shared.length, 0);
  const head = await app(new Request('https://horizontenews.app.br/noticia/icon.png', { method: 'HEAD' }));
  assert.equal(head.status, 200);
});

test('IDs de matéria continuam usando a página de compartilhamento', async () => {
  const { app, origin, shared } = make();
  for (const id of ['abc123', 'Zx_9-k', 'a'.repeat(40)]) {
    assert.equal(await (await app(new Request(`https://horizontenews.app.br/noticia/${id}`))).text(), 'share');
  }
  assert.deepEqual(shared.length, 3); assert.equal(origin.length, 0);
});

test('POST em /noticia/icon.png não é repassado', async () => {
  const { app, origin } = make();
  const res = await app(new Request('https://horizontenews.app.br/noticia/icon.png', { method: 'POST' }));
  assert.notEqual(await res.text(), 'arquivo');
  assert.equal(origin.length, 0);
});