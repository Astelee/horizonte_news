// Token OAuth2 da conta de serviço (googleAuth.js): o POST ao Google não pode
// travar o handler — com fetch travado, rejeita 504 dentro do limite.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { createGoogleAuth } from '../src/googleAuth.js';

function makeAuth(fetchImpl, fetchTimeoutMs = 50) {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
  return createGoogleAuth({
    serviceAccountJson: JSON.stringify({
      client_email: 'sa@test.iam.gserviceaccount.com',
      private_key: pem,
    }),
    fetchImpl,
    fetchTimeoutMs,
  });
}

test('token OAuth travado rejeita 504 dentro do limite', async () => {
  const auth = makeAuth(() => new Promise(() => {})); // nunca resolve
  const start = Date.now();
  await assert.rejects(
    () => auth(['https://www.googleapis.com/auth/datastore']),
    (e) => e.status === 504 && e.code === 'upstream_timeout');
  assert.ok(Date.now() - start < 5000, 'não esperou o OAuth travado');
});

test('token OAuth ok devolve o access_token (e usa o cache na segunda vez)', async () => {
  let calls = 0;
  const auth = makeAuth(async () => {
    calls += 1;
    return { ok: true, json: async () => ({ access_token: 'tok', expires_in: 3600 }) };
  }, 5000);
  assert.equal(await auth(['https://www.googleapis.com/auth/datastore']), 'tok');
  assert.equal(await auth(['https://www.googleapis.com/auth/datastore']), 'tok');
  assert.equal(calls, 1);
});
