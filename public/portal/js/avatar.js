// Foto de perfil do portal — espelha lib/widgets/profile_edit_sheets.dart
// (pickAndUploadAvatar, showAvatarOptionsSheet, removeAvatar) +
// lib/services/avatar_upload_service.dart + avatar_approval_service.dart +
// lib/widgets/avatar_crop_screen.dart.
//
// Fluxo do app, replicado:
//  - Toque no avatar → sheet "Trocar / Remover foto" (o "botão de câmera"
//    do briefing é o botão com ícone de câmera no avatar, que abre a
//    escolha da imagem — NÃO há câmera: o picker é SÓ galeria).
//  - Picker da galeria (input file, sem capture), recorte circular 1:1
//    com zoom/arrastar (canvas próprio), saída até 1024 px.
//  - Upload Cloudinary unsigned POST, só `upload_preset =
//    horizonte_news_avatars` (mesmo preset do app), retorna secure_url.
//  - Submit em avatarApprovals/{uid} {uid, userName, pendingPhotoUrl,
//    previousPhotoUrl, status:'pending', submittedAt, reviewedAt:null,
//    reviewedBy:null}; o admin aprova e grava users_xp.photoUrl.
//  - Remover = delete photoUrl em users_xp + updatePhotoURL(null) no Auth
//    (imediato, sem aprovação). NÃO apaga a pendência em avatarApprovals:
//    as regras não permitem ao dono apagar o doc.
//
// Escrita via sdkHandles() (como comments.js): firebase.js só grava nas
// coleções permitidas (ver security.test.mjs) — avatarApprovals e a
// remoção da foto vivem aqui. ES module: as funções puras são testáveis
// em Node; só o sheet/crop tocam o DOM.
import * as F from './firebase.js';
import { esc } from './render.js';
import { showToast } from './toast.js';

export const CLOUDINARY_AVATAR_CLOUD = 'pcja5a5l';
export const CLOUDINARY_AVATAR_PRESET = 'horizonte_news_avatars';
export const AVATAR_UPLOAD_URL = `https://api.cloudinary.com/v1_1/${CLOUDINARY_AVATAR_CLOUD}/image/upload`;
export const AVATAR_MAX_DIMENSION = 1024;
export const AVATAR_MAX_ZOOM = 3;

// ── Upload (Cloudinary unsigned) ──────────────────────────────────────────
/** Envia a foto recortada e devolve a secure_url. `file` é um Blob/File;
 *  `fetchFn`/`FormDataCtor` são injetáveis (testes). */
export async function uploadAvatarPhoto(file, { fetchFn = fetch, FormDataCtor = FormData } = {}) {
  if (!file) { const e = new Error('empty-file'); e.code = 'empty-file'; throw e; }
  const form = new FormDataCtor();
  form.append('upload_preset', CLOUDINARY_AVATAR_PRESET);
  form.append('file', file);
  let res;
  try {
    res = await fetchFn(AVATAR_UPLOAD_URL, { method: 'POST', body: form });
  } catch {
    const e = new Error('upload-offline'); e.code = 'upload-offline'; throw e;
  }
  let data = null;
  try { data = await res.json(); } catch { /* corpo inválido */ }
  if (!res.ok || !data?.secure_url) {
    const msg = data?.error?.message || `HTTP ${res.status}`;
    const e = new Error(`upload-failed: ${msg}`); e.code = 'upload-failed'; throw e;
  }
  return data.secure_url;
}

// ── Recorte 1:1 (canvas próprio) ───────────────────────────────────────────
/** Retângulo-fonte do recorte quadrado: base = menor lado; zoom 1..3
 *  afasta/aproxima; dx/dy deslocam o centro (limitados à imagem). Puro. */
export function computeCropRect(imgW, imgH, { zoom = 1, dx = 0, dy = 0 } = {}) {
  const w = Math.max(1, Number(imgW) || 1), h = Math.max(1, Number(imgH) || 1);
  const z = Math.min(AVATAR_MAX_ZOOM, Math.max(1, Number(zoom) || 1));
  const size = Math.min(w, h) / z;
  const maxDx = Math.max(0, (w - size) / 2), maxDy = Math.max(0, (h - size) / 2);
  const ox = Math.min(Math.max(Number(dx) || 0, -maxDx), maxDx);
  const oy = Math.min(Math.max(Number(dy) || 0, -maxDy), maxDy);
  return {
    sx: Math.min(Math.max(w / 2 + ox - size / 2, 0), Math.max(0, w - size)),
    sy: Math.min(Math.max(h / 2 + oy - size / 2, 0), Math.max(0, h - size)),
    sw: size, sh: size,
  };
}

/** Desenha o recorte num canvas quadrado de outSize px. Puro (ctx falso
 *  nos testes só registra a chamada). */
export function drawCroppedImage(ctx, img, rect, outSize) {
  ctx.drawImage(img, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, outSize, outSize);
}

// ── Aprovação ─────────────────────────────────────────────────────────────
/** Valida e monta o documento de avatarApprovals/{uid} (sem submittedAt —
 *  o Firestore grava com serverTimestamp). Mesmos campos do app. */
export function buildApprovalData({ uid, userName, pendingPhotoUrl, previousPhotoUrl = null } = {}) {
  if (!uid || typeof uid !== 'string') { const e = new Error('no-user'); e.code = 'no-user'; throw e; }
  if (!userName || !String(userName).trim()) { const e = new Error('no-name'); e.code = 'no-name'; throw e; }
  if (!/^https:\/\//i.test(String(pendingPhotoUrl || ''))) { const e = new Error('bad-photo-url'); e.code = 'bad-photo-url'; throw e; }
  return {
    uid,
    userName: String(userName).trim(),
    pendingPhotoUrl: String(pendingPhotoUrl),
    previousPhotoUrl: previousPhotoUrl || null,
    status: 'pending',
  };
}

let sdkCache = null;
async function sdk() {
  if (!sdkCache) sdkCache = await F.sdkHandles();
  return sdkCache;
}

/** Registra a foto como pendente de aprovação (reenvio sobrescreve a
 *  solicitação anterior, como a regra permite). `save` injeta a gravação
 *  (testes); o padrão grava via SDK. */
export async function submitAvatarApproval({ uid, userName, pendingPhotoUrl, previousPhotoUrl = null, save } = {}) {
  const data = buildApprovalData({ uid, userName, pendingPhotoUrl, previousPhotoUrl });
  if (save) { await save(data); return data; }
  const { db, fsM } = await sdk();
  await fsM.setDoc(fsM.doc(db, 'avatarApprovals', uid), {
    ...data, submittedAt: fsM.serverTimestamp(), reviewedAt: null, reviewedBy: null,
  });
  return data;
}

/** Lê a solicitação de aprovação do usuário (leitura permitida ao dono).
 *  null quando não há nenhuma. `read` injeta a leitura (testes). */
export async function getAvatarApproval(uid, { read } = {}) {
  if (!uid) return null;
  if (read) return read(uid);
  const { db, fsM } = await sdk();
  const snap = await fsM.getDoc(fsM.doc(db, 'avatarApprovals', uid));
  return snap.exists() ? snap.data() : null;
}

/** 'pending' | 'approved' | 'rejected' | null — para o selo "aguardando
 *  aprovação" do perfil. */
export const avatarPendingStatus = (approval) => {
  const s = approval?.status;
  return s === 'pending' || s === 'approved' || s === 'rejected' ? s : null;
};

/** Remove a foto de perfil (imediato, sem aprovação). `remove` injeta a
 *  gravação (testes); o padrão apaga photoUrl + updatePhotoURL(null). */
export async function removeProfilePhoto({ uid, remove } = {}) {
  if (!uid) { const e = new Error('no-user'); e.code = 'no-user'; throw e; }
  if (remove) { await remove(uid); return true; }
  const { auth, authM, db, fsM } = await sdk();
  await fsM.setDoc(fsM.doc(db, 'users_xp', uid), { photoUrl: fsM.deleteField() }, { merge: true });
  const user = auth.currentUser;
  if (user) await authM.updateProfile(user, { photoURL: null });
  return true;
}

// ── Sheet "Trocar / Remover foto" + tela "Ajustar foto" ────────────────────
export const AVATAR_CSS = `
.av-sheet{max-width:480px}
.av-sheet .ns-modal-body{padding:8px 0 4px}
.av-opt{display:flex;align-items:center;gap:12px;width:100%;padding:14px 20px;background:none;border:0;font:inherit;color:#fff;text-align:left;cursor:pointer;text-decoration:none}
.av-opt:hover{background:rgba(255,255,255,.04)}
.av-opt--danger{color:#ff5252}
.av-opt svg{flex:none;width:22px;height:22px;fill:currentColor}
.av-crop-view{position:relative;width:280px;height:280px;margin:8px auto;border-radius:50%;overflow:hidden;border:2px solid rgba(255,138,0,.6);touch-action:none;cursor:grab}
.av-crop-view:active{cursor:grabbing}
.av-crop-view canvas{width:100%;height:100%;display:block}
.av-crop-zoom{display:flex;align-items:center;gap:10px;padding:12px 20px 4px}
.av-crop-zoom input{flex:1;accent-color:#ff6b00}
.av-crop-actions{display:flex;gap:10px;padding:12px 20px 16px}
.av-crop-actions .btn{flex:1}
.av-note{padding:0 20px 8px;color:var(--mute,#8a8a8a);font-size:12px;line-height:1.5}
`;

let cssInjected = false;
function ensureCss(doc) {
  if (cssInjected || !doc) return;
  if (doc.getElementById && doc.getElementById('avatar-css')) { cssInjected = true; return; }
  const style = doc.createElement('style');
  style.id = 'avatar-css';
  style.textContent = AVATAR_CSS;
  doc.head.appendChild(style);
  cssInjected = true;
}

const CAMERA_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm7-10h-2.6l-1.7-2.6A1 1 0 0 0 13.9 2H10a1 1 0 0 0-.8.4L7.6 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2Z"/></svg>';
const TRASH_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 7h12l-1 13H7Zm3-4h6l1 2h4v2H4V5h4Zm-2 6h2v8H7Zm4 0h2v8h-2Zm4 0h2v8h-2Z"/></svg>';
const STAR_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l2.9 6.3 6.9.8-5.1 4.7 1.4 6.8L12 17.2 5.9 20.6l1.4-6.8L2.2 9.1l6.9-.8Z"/></svg>';

function loadImage(dataUrl, doc) {
  return new Promise((resolve, reject) => {
    const img = new doc.defaultView.Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('bad-image'));
    img.src = dataUrl;
  });
}

/** Abre o sheet de foto de perfil. `getXp` devolve o doc users_xp atual
 *  (para previousPhotoUrl e o nome); `onSubmitted`/`onRemoved` avisam o
 *  perfil para atualizar o selo de pendência. Devolve a função de fechar. */
export function openAvatarSheet({ uid, user, getXp = () => null, onSubmitted = () => {}, onRemoved = () => {}, doc = typeof document !== 'undefined' ? document : null } = {}) {
  if (!doc || !doc.createElement || !doc.body) return () => {};
  ensureCss(doc);
  const xp = getXp() || {};
  const hasPhoto = !!(xp.photoUrl || user?.photoURL);
  const displayName = (xp.displayName || user?.displayName || '').trim() || (user?.email || '').split('@')[0] || 'Leitor';

  const overlay = doc.createElement('div');
  overlay.className = 'ns-modal-overlay';
  overlay.innerHTML = `<div class="ns-modal av-sheet" role="dialog" aria-modal="true" aria-labelledby="av-title">
    <div class="ns-modal-head"><span class="ns-modal-title" id="av-title">Foto de perfil</span>
    <button type="button" class="ns-close" aria-label="Fechar" data-close>×</button></div>
    <div class="ns-modal-body">
      <button type="button" class="av-opt" data-act="change">${CAMERA_SVG}<span>Trocar foto</span></button>
      ${hasPhoto ? `<button type="button" class="av-opt av-opt--danger" data-act="remove">${TRASH_SVG}<span>Remover foto</span></button>` : ''}
      <a class="av-opt" href="/avatares-premium" data-link data-act="premium">${STAR_SVG}<span>Avatares Premium</span></a>
      <p class="av-note">A foto nova passa por aprovação da equipe antes de aparecer. Enquanto isso, sua foto atual continua valendo.</p>
    </div></div>
    <input type="file" accept="image/*" hidden data-file-input>`;
  doc.body.appendChild(overlay);
  const close = () => { overlay.remove(); doc.removeEventListener('keydown', onKey, true); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  doc.addEventListener('keydown', onKey, true);
  const fileInput = overlay.querySelector('[data-file-input]');

  overlay.addEventListener('click', async (e) => {
    if (e.target === overlay || e.target.closest('[data-close]')) { close(); return; }
    const act = e.target.closest('[data-act]')?.dataset?.act;
    if (!act) return;
    if (act === 'premium') { close(); return; } // o roteador intercepta o data-link
    if (act === 'change') { fileInput.click(); return; }
    if (act === 'remove') {
      const btn = e.target.closest('[data-act]');
      btn.disabled = true;
      try {
        await removeProfilePhoto({ uid });
        showToast('Foto removida.');
        onRemoved();
        close();
      } catch {
        showToast('Não foi possível remover a foto. Tente novamente.');
        btn.disabled = false;
      }
    }
  });

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    let dataUrl;
    try {
      dataUrl = await new Promise((resolve, reject) => {
        const r = new doc.defaultView.FileReader();
        r.onload = () => resolve(r.result);
        r.onerror = () => reject(new Error('read-failed'));
        r.readAsDataURL(file);
      });
    } catch { showToast('Não foi possível ler a imagem.'); return; }
    let img;
    try { img = await loadImage(dataUrl, doc); } catch { showToast('Imagem inválida. Escolha outra foto.'); return; }
    openCropScreen({ doc, img, uid, displayName, previousPhotoUrl: xp.photoUrl || null, onSubmitted, onCloseSheet: close });
  });

  return close;
}

/** Tela "Ajustar foto": recorte circular 1:1 com zoom (slider) e arrastar
 *  (pointer). Salvar → upload Cloudinary → submit para aprovação. */
function openCropScreen({ doc, img, uid, displayName, previousPhotoUrl, onSubmitted, onCloseSheet }) {
  const overlay = doc.createElement('div');
  overlay.className = 'ns-modal-overlay';
  overlay.innerHTML = `<div class="ns-modal av-sheet" role="dialog" aria-modal="true" aria-labelledby="av-crop-title">
    <div class="ns-modal-head"><span class="ns-modal-title" id="av-crop-title">Ajustar foto</span>
    <button type="button" class="ns-close" aria-label="Fechar" data-close>×</button></div>
    <div class="ns-modal-body">
      <div class="av-crop-view"><canvas data-crop-canvas width="560" height="560"></canvas></div>
      <div class="av-crop-zoom"><span aria-hidden="true">−</span><input type="range" min="1" max="3" step="0.05" value="1" aria-label="Zoom" data-zoom><span aria-hidden="true">+</span></div>
      <p class="av-note">Arraste para posicionar e use o zoom para aproximar. A foto aparece em círculo no seu perfil.</p>
      <div class="av-crop-actions"><button type="button" class="btn btn--ghost" data-close>Voltar</button>
      <button type="button" class="btn" data-save>Salvar foto</button></div>
      <p class="av-note" data-status role="status" aria-live="polite"></p>
    </div></div>`;
  doc.body.appendChild(overlay);
  const canvas = overlay.querySelector('[data-crop-canvas]');
  const g = canvas.getContext('2d');
  const zoomInput = overlay.querySelector('[data-zoom]');
  const statusEl = overlay.querySelector('[data-status]');
  const saveBtn = overlay.querySelector('[data-save]');
  const state = { zoom: 1, dx: 0, dy: 0 };
  const view = 560;

  const draw = () => {
    const rect = computeCropRect(img.naturalWidth || img.width, img.naturalHeight || img.height, state);
    g.clearRect(0, 0, view, view);
    drawCroppedImage(g, img, rect, view);
  };
  draw();

  let dragging = false, lastX = 0, lastY = 0;
  const viewEl = overlay.querySelector('.av-crop-view');
  viewEl.addEventListener('pointerdown', (e) => {
    dragging = true; lastX = e.clientX; lastY = e.clientY;
    viewEl.setPointerCapture?.(e.pointerId);
  });
  viewEl.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const rect = computeCropRect(img.naturalWidth || img.width, img.naturalHeight || img.height, state);
    state.dx += (e.clientX - lastX) * (rect.sw / view);
    state.dy += (e.clientY - lastY) * (rect.sh / view);
    lastX = e.clientX; lastY = e.clientY;
    draw();
  });
  const endDrag = () => { dragging = false; };
  viewEl.addEventListener('pointerup', endDrag);
  viewEl.addEventListener('pointercancel', endDrag);
  zoomInput.addEventListener('input', () => { state.zoom = Number(zoomInput.value); draw(); });

  const close = () => { overlay.remove(); doc.removeEventListener('keydown', onKey, true); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  doc.addEventListener('keydown', onKey, true);
  overlay.addEventListener('click', async (e) => {
    if (e.target === overlay || e.target.closest('[data-close]')) { close(); return; }
    if (!e.target.closest('[data-save]')) return;
    saveBtn.disabled = true;
    statusEl.textContent = 'Enviando…';
    try {
      const out = doc.createElement('canvas');
      const outSize = Math.min(AVATAR_MAX_DIMENSION, img.naturalWidth || img.width, img.naturalHeight || img.height);
      out.width = outSize; out.height = outSize;
      const og = out.getContext('2d');
      drawCroppedImage(og, img, computeCropRect(img.naturalWidth || img.width, img.naturalHeight || img.height, state), outSize);
      const blob = await new Promise((resolve) => out.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('crop-failed');
      const url = await uploadAvatarPhoto(blob);
      await submitAvatarApproval({ uid, userName: displayName, pendingPhotoUrl: url, previousPhotoUrl });
      showToast('Foto enviada! Ela vai aparecer assim que for aprovada pela nossa equipe.');
      onSubmitted();
      close();
      onCloseSheet();
    } catch {
      statusEl.textContent = 'Não foi possível enviar a foto. Verifique sua conexão e tente novamente.';
      saveBtn.disabled = false;
    }
  });
  return close;
}
