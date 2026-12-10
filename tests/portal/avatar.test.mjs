// Testes da foto de perfil do portal (item 1 — paridade site↔app).
// Cobre upload Cloudinary, recorte 1:1, submit para aprovação, remoção e
// selo de pendência — tudo com mocks (sem Firestore, sem rede, sem DOM).
// Rodar:  TZ=America/Fortaleza node --test tests/portal/avatar.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  AVATAR_UPLOAD_URL, CLOUDINARY_AVATAR_PRESET, AVATAR_MAX_ZOOM,
  uploadAvatarPhoto, computeCropRect, drawCroppedImage, buildApprovalData,
  submitAvatarApproval, getAvatarApproval, removeProfilePhoto, avatarPendingStatus,
} from '../../public/portal/js/avatar.js';

// ── Upload Cloudinary ───────────────────────────────────────────────────────
class FakeFormData {
  constructor() { this.fields = {}; }
  append(k, v) { this.fields[k] = v; }
}

test('uploadAvatarPhoto: POST no endpoint Cloudinary com o preset do app', async () => {
  const seen = [];
  const fetchFn = async (url, opts) => {
    seen.push([url, opts]);
    return { ok: true, json: async () => ({ secure_url: 'https://res.cloudinary.com/pcja5a5l/image/upload/v1/avatar.png' }) };
  };
  const file = { name: 'foto.png' };
  const url = await uploadAvatarPhoto(file, { fetchFn, FormDataCtor: FakeFormData });
  assert.equal(url, 'https://res.cloudinary.com/pcja5a5l/image/upload/v1/avatar.png');
  assert.equal(seen.length, 1);
  assert.equal(seen[0][0], AVATAR_UPLOAD_URL);
  assert.equal(seen[0][1].method, 'POST');
  assert.equal(seen[0][1].body.fields.upload_preset, CLOUDINARY_AVATAR_PRESET);
  assert.equal(seen[0][1].body.fields.file, file);
});

test('uploadAvatarPhoto: falha sem secure_url, com erro HTTP e sem rede', async () => {
  const bad = async () => ({ ok: true, json: async () => ({}) });
  await assert.rejects(() => uploadAvatarPhoto({}, { fetchFn: bad, FormDataCtor: FakeFormData }), /upload-failed/);
  const err = async () => ({ ok: false, status: 400, json: async () => ({ error: { message: 'Invalid preset' } }) });
  await assert.rejects(() => uploadAvatarPhoto({}, { fetchFn: err, FormDataCtor: FakeFormData }), /Invalid preset/);
  const offline = async () => { throw new Error('net'); };
  await assert.rejects(() => uploadAvatarPhoto({}, { fetchFn: offline, FormDataCtor: FakeFormData }), /upload-offline/);
  await assert.rejects(() => uploadAvatarPhoto(null, { fetchFn: bad, FormDataCtor: FakeFormData }), /empty-file/);
});

// ── Recorte 1:1 ─────────────────────────────────────────────────────────────
test('computeCropRect: quadrado cheio sem zoom; metade com zoom 2; zoom limitado a 3', () => {
  assert.deepEqual(computeCropRect(800, 800, {}), { sx: 0, sy: 0, sw: 800, sh: 800 });
  assert.deepEqual(computeCropRect(800, 800, { zoom: 2 }), { sx: 200, sy: 200, sw: 400, sh: 400 });
  assert.deepEqual(computeCropRect(900, 900, { zoom: 99 }), { sx: 300, sy: 300, sw: 300, sh: 300 });
  assert.equal(AVATAR_MAX_ZOOM, 3);
});

test('computeCropRect: imagem larga usa o menor lado e centraliza; dx/dy limitados', () => {
  assert.deepEqual(computeCropRect(2000, 1000, {}), { sx: 500, sy: 0, sw: 1000, sh: 1000 });
  // dx empurra o recorte para a direita até o limite da imagem.
  const r = computeCropRect(2000, 1000, { dx: 10000 });
  assert.equal(r.sx, 1000);
  assert.equal(r.sy, 0);
  const l = computeCropRect(2000, 1000, { dx: -10000 });
  assert.equal(l.sx, 0);
  // Com zoom máximo não há margem para deslocar.
  const z = computeCropRect(1000, 1000, { zoom: 3, dx: 500, dy: 500 });
  assert.ok(z.sx >= 0 && z.sx + z.sw <= 1000);
  assert.ok(z.sy >= 0 && z.sy + z.sh <= 1000);
});

test('drawCroppedImage: repassa o retângulo e o tamanho de saída ao canvas', () => {
  const calls = [];
  const ctx = { drawImage: (...a) => calls.push(a) };
  drawCroppedImage(ctx, { fake: 'img' }, { sx: 10, sy: 20, sw: 100, sh: 100 }, 512);
  assert.deepEqual(calls, [[{ fake: 'img' }, 10, 20, 100, 100, 0, 0, 512, 512]]);
});

// ── Aprovação ───────────────────────────────────────────────────────────────
test('buildApprovalData: mesmos campos do app; previousPhotoUrl null por padrão', () => {
  const d = buildApprovalData({ uid: 'u1', userName: ' Ana ', pendingPhotoUrl: 'https://img.x/foto.png', previousPhotoUrl: 'https://img.x/antiga.png' });
  assert.deepEqual(d, {
    uid: 'u1', userName: 'Ana', pendingPhotoUrl: 'https://img.x/foto.png',
    previousPhotoUrl: 'https://img.x/antiga.png', status: 'pending',
  });
  assert.equal(buildApprovalData({ uid: 'u1', userName: 'Ana', pendingPhotoUrl: 'https://img.x/f.png' }).previousPhotoUrl, null);
});

test('buildApprovalData: rejeita sem uid, sem nome ou com URL inválida', () => {
  assert.throws(() => buildApprovalData({ uid: '', userName: 'Ana', pendingPhotoUrl: 'https://img.x/f.png' }), /no-user/);
  assert.throws(() => buildApprovalData({ uid: 'u1', userName: '  ', pendingPhotoUrl: 'https://img.x/f.png' }), /no-name/);
  assert.throws(() => buildApprovalData({ uid: 'u1', userName: 'Ana', pendingPhotoUrl: 'http://img.x/f.png' }), /bad-photo-url/);
  assert.throws(() => buildApprovalData({ uid: 'u1', userName: 'Ana', pendingPhotoUrl: 'data:image/png;base64,x' }), /bad-photo-url/);
});

test('submitAvatarApproval: grava via save injetado; getAvatarApproval lê via read', async () => {
  const saved = [];
  const data = await submitAvatarApproval({
    uid: 'u1', userName: 'Ana', pendingPhotoUrl: 'https://img.x/nova.png', previousPhotoUrl: 'https://img.x/antiga.png',
    save: async (d) => saved.push(d),
  });
  assert.equal(saved.length, 1);
  assert.equal(saved[0].status, 'pending');
  assert.equal(saved[0].uid, 'u1');
  assert.equal(data.pendingPhotoUrl, 'https://img.x/nova.png');
  assert.deepEqual(await getAvatarApproval('u1', { read: async () => saved[0] }), saved[0]);
  assert.equal(await getAvatarApproval('u2', { read: async () => null }), null);
  assert.equal(await getAvatarApproval(null), null);
});

test('avatarPendingStatus: pending/approved/rejected; resto é null', () => {
  assert.equal(avatarPendingStatus({ status: 'pending' }), 'pending');
  assert.equal(avatarPendingStatus({ status: 'approved' }), 'approved');
  assert.equal(avatarPendingStatus({ status: 'rejected' }), 'rejected');
  assert.equal(avatarPendingStatus({ status: 'outro' }), null);
  assert.equal(avatarPendingStatus(null), null);
  assert.equal(avatarPendingStatus({}), null);
});

// ── Remoção ─────────────────────────────────────────────────────────────────
test('removeProfilePhoto: chama remove injetado; exige uid', async () => {
  const removed = [];
  assert.equal(await removeProfilePhoto({ uid: 'u1', remove: async (uid) => removed.push(uid) }), true);
  assert.deepEqual(removed, ['u1']);
  await assert.rejects(() => removeProfilePhoto({ uid: '', remove: async () => {} }), /no-user/);
});
