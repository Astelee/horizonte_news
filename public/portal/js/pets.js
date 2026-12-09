// Página de pets do portal — espelha a tela de pets do app
// (lib/screens/pet_screen.dart): herói do pet equipado + grade dos 30 pets +
// detalhe com botão EQUIPAR PET. O pet equipado é o mesmo do app
// (users_xp.equippedPetId); sem pet equipado, vale o fallbackForLevel(nível).
// A trava de nível é client-side, como no app (as rules não validam nível
// para equippedPetId). Deslogado vê só um convite para entrar.
import { PETS, petById, fallbackForLevel, isUnlocked, unlockedCount } from './pets-data.js';
import { renderPetCanvas } from './pets-art.js';
import * as F from './firebase.js';
import { buildProgress, clampLevel } from './levels.js';
import { esc } from './render.js';

// ── Modelo puro (testável em Node) ──────────────────────────────────────────
export const levelOf = (xp) => buildProgress(xp || {}).level;

export function equippedPetFor({ level = 1, equippedId = null } = {}) {
  return petById(equippedId) || fallbackForLevel(clampLevel(level));
}

export function buildPetsModel({ pets = PETS, level = 1, equippedId = null } = {}) {
  const lv = clampLevel(level);
  const list = Array.isArray(pets) ? pets : [];
  const equipped = petById(equippedId) || fallbackForLevel(lv);
  const unlocked = list.filter((p) => isUnlocked(p, lv));
  const locked = list.filter((p) => !isUnlocked(p, lv));
  return {
    level: lv,
    pets: list,
    equipped,
    unlocked,
    locked,
    unlockedCount: unlocked.length,
    total: list.length,
    hero: { pet: equipped, level: lv, unlockedCount: unlocked.length, total: list.length },
  };
}

export const canEquip = (pet, level) => !!pet && isUnlocked(pet, level);

/** Equipa um pet: só desbloqueado (levelRequired <= nível). Lança erro se
 *  bloqueado/desconhecido/sem usuário; a gravação é feita por `save`
 *  (padrão: F.setEquippedPet). Quem chama só muda o estado local depois
 *  que esta promessa resolve — falha de gravação não muda nada local. */
export async function equipPet({ pet, level, uid, save = F.setEquippedPet } = {}) {
  if (!uid) { const e = new Error('no-user'); e.code = 'no-user'; throw e; }
  if (!pet || !petById(pet.id)) { const e = new Error('pet-unknown'); e.code = 'pet-unknown'; throw e; }
  if (!canEquip(pet, level)) { const e = new Error('pet-locked'); e.code = 'pet-locked'; throw e; }
  await save(uid, pet.id);
  return pet;
}

// ── Cartão do pet no perfil (/perfil) ───────────────────────────────────────
// Reusado por auth-ui.js dentro do paint() do perfil (que já repinta quando
// o XP muda). Sem documento de XP, não mostra nada.
export function petCardHtml(xp) {
  if (!xp || typeof xp !== 'object') return '';
  const level = levelOf(xp);
  const pet = equippedPetFor({ level, equippedId: xp.equippedPetId });
  if (!pet) return '';
  return `<section class="panel petcard" aria-label="Pet equipado">
    <div class="petcard__in">
      <canvas data-pet-id="${esc(pet.id)}" data-pet-size="64" width="64" height="64" aria-hidden="true"></canvas>
      <div class="petcard__tx"><strong>${esc(pet.name)}</strong><span class="muted">Pet equipado · Nível ${level}</span></div>
      <a class="btn btn--ghost" href="/pets" data-link>Ver pets</a>
    </div></section>`;
}

// Desenha todos os canvas de pet dentro de `root` (grade, herói, detalhe,
// cartão do perfil). Nunca quebra a página se a arte falhar.
export function paintPetCanvases(root) {
  if (!root || !root.querySelectorAll) return;
  root.querySelectorAll('canvas[data-pet-id]').forEach((cv) => {
    try {
      const pet = petById(cv.dataset.petId);
      if (!pet) return;
      renderPetCanvas(cv, pet, { size: Number(cv.dataset.petSize) || 92, dimmed: cv.dataset.petDimmed === '1' });
    } catch { /* arte indisponível: mantém o cartão sem desenho */ }
  });
}

// ── Animação do pet em destaque ────────────────────────────────────────────
// Como o PetDisplay do app (ciclo de 5 s, quadro inicial 0.12): só o pet do
// herói e o do detalhe animam. Os 30 cartões da grade ficam estáticos —
// redesenhar 30 canvas a cada quadro custaria bateria no celular. Com
// movimento reduzido, desenha um quadro estático e não liga o loop.
const PET_ANIM_MS = 5000;
const reduceMotion = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
let petAnimRaf = 0;

export function stopPetAnim() {
  if (petAnimRaf) { cancelAnimationFrame(petAnimRaf); petAnimRaf = 0; }
}

/** Anima os canvas do herói e do detalhe dentro de `root` (chamar após cada
 *  render; a montagem anterior é parada). Sem canvas, não faz nada. */
export function startPetAnim(root) {
  stopPetAnim();
  if (!root || !root.querySelectorAll) return;
  const targets = [...root.querySelectorAll('.pets__hero canvas[data-pet-id], .pets__sheet canvas[data-pet-id]')]
    .map((cv) => ({ cv, pet: petById(cv.dataset.petId), size: Number(cv.dataset.petSize) || 92 }))
    .filter((x) => x.pet);
  if (!targets.length) return;
  const draw = (t) => {
    for (const { cv, pet, size } of targets) {
      try { renderPetCanvas(cv, pet, { size, time: t }); } catch { /* mantém o quadro anterior */ }
    }
  };
  draw(0.12); // quadro inicial do app
  if (reduceMotion.matches) return;
  const loop = (now) => {
    petAnimRaf = 0;
    draw(((now || 0) % PET_ANIM_MS) / PET_ANIM_MS);
    if (!document.hidden) petAnimRaf = requestAnimationFrame(loop);
  };
  petAnimRaf = requestAnimationFrame(loop);
}

// ── Página /pets ────────────────────────────────────────────────────────────
const LOCK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';

function heroHtml(hero) {
  const { pet, level, unlockedCount: n, total } = hero;
  return `<section class="pets__hero" style="--pet-c:${esc(pet.primary)}">
    <canvas data-pet-id="${esc(pet.id)}" data-pet-size="92" width="92" height="92" aria-hidden="true"></canvas>
    <div class="pets__hero-tx">
      <p class="pets__kicker">Pet equipado</p>
      <h2>${esc(pet.name)}</h2>
      <p class="pets__desc">${esc(pet.description)}</p>
      <p class="pets__meta">Nível atual: ${level} &nbsp;•&nbsp; ${n}/${total} desbloqueados</p>
    </div></section>`;
}

function cardHtml(pet, { unlocked, equipped }) {
  const tag = unlocked
    ? `<span class="pets__tag"${equipped ? ` style="color:${esc(pet.primary)}"` : ''}>${equipped ? 'EQUIPADO' : `NÍVEL ${pet.levelRequired}`}</span>`
    : `<span class="pets__tag pets__tag--locked">${LOCK_SVG}NÍVEL ${pet.levelRequired}</span>`;
  return `<button type="button" class="pets__card${equipped ? ' is-equipped' : ''}${unlocked ? '' : ' is-locked'}" style="--pet-c:${esc(pet.primary)}"
      ${unlocked ? `data-pet-open="${esc(pet.id)}"` : 'disabled aria-disabled="true" aria-label="' + esc(`${pet.name}, bloqueado até o nível ${pet.levelRequired}`) + '"'}>
    <canvas data-pet-id="${esc(pet.id)}" data-pet-size="92" data-pet-dimmed="${unlocked ? '0' : '1'}" width="92" height="92" aria-hidden="true"></canvas>
    <span class="pets__name">${esc(pet.name)}</span>${tag}</button>`;
}

function detailHtml(pet, { equipped, saving, error }) {
  return `<div class="pets__modal" role="dialog" aria-modal="true" aria-label="${esc(pet.name)}">
    <div class="pets__sheet" style="--pet-c:${esc(pet.primary)}">
      <button type="button" class="pets__close" data-pet-close aria-label="Fechar">✕</button>
      <canvas data-pet-id="${esc(pet.id)}" data-pet-size="180" width="180" height="180" aria-hidden="true"></canvas>
      <h2>${esc(pet.name)}</h2>
      <p class="pets__unlock" style="color:${esc(pet.primary)}">Desbloqueado no nível ${pet.levelRequired}</p>
      <p class="pets__desc pets__desc--center">${esc(pet.description)}</p>
      ${error ? `<p class="alert alert--err" role="alert">${esc(error)}</p>` : ''}
      <button type="button" class="btn pets__equip" data-pet-equip="${esc(pet.id)}" ${equipped || saving ? 'disabled' : ''}>${saving ? 'Equipando…' : equipped ? '✓ EQUIPADO' : 'EQUIPAR PET'}</button>
    </div></div>`;
}

function pageHtml(model, { detail = null, saving = false, error = '' } = {}) {
  const { equipped } = model;
  const cards = model.pets.map((p) => cardHtml(p, { unlocked: isUnlocked(p, model.level), equipped: p.id === equipped.id })).join('');
  return `<div class="wrap pets">
    <nav class="crumbs" aria-label="Você está em"><a href="/" data-link>Início</a><span>Pets</span></nav>
    <h1 class="page-title">Pets</h1>
    <p class="pets__sub">Seu companheiro luminoso</p>
    ${heroHtml(model.hero)}
    <div class="pets__grid" role="list">${cards}</div>
    ${detail ? detailHtml(detail, { equipped: detail.id === equipped.id, saving, error }) : ''}
  </div>`;
}

const inviteHtml = `<div class="wrap narrow"><nav class="crumbs" aria-label="Você está em"><a href="/" data-link>Início</a><span>Pets</span></nav>
  <h1 class="page-title">Pets</h1>
  <div class="empty"><h2>Entre para ver seus pets</h2>
  <p>Os pets acompanham seu nível e são os mesmos do aplicativo Horizonte News.</p>
  <div class="empty__actions"><a class="btn" href="/entrar?next=/pets" data-link>Entrar</a><a class="btn btn--ghost" href="/cadastro" data-link>Criar conta</a></div></div></div>`;

const loadErrorHtml = `<div class="wrap"><div class="empty"><h2>Não foi possível carregar seus pets</h2>
  <p>Verifique sua conexão e tente novamente.</p><button class="btn" data-retry>Tentar novamente</button></div></div>`;

/** Monta a página /pets dentro de host.$app. host segue o padrão das telas
 *  de conta: { $app, setMeta, navigate, cleanup, current }. */
export async function mountPetsPage(host) {
  const { $app, current } = host;
  let user = null;
  try { user = await F.currentUser(); } catch { if (current()) $app.innerHTML = loadErrorHtml; return; }
  if (!current()) return;
  if (!user) { $app.innerHTML = inviteHtml; return; }

  let xp = null;
  try { xp = await F.getXpProfile(user.uid); } catch { /* segue sem perfil: nível 1 + fallback */ }
  if (!current()) return;

  const state = { detail: null, saving: false, error: '' };
  const model = () => buildPetsModel({ level: levelOf(xp), equippedId: xp?.equippedPetId });

  const render = () => {
    $app.innerHTML = pageHtml(model(), state);
    paintPetCanvases($app);
    startPetAnim($app);
  };
  render();

  // Perfil muda (XP ganho, pet equipado no app): repinta sem recarregar.
  try {
    const off = await F.watchXpProfile(user.uid, (d) => {
      if (!current()) return;
      if (d) { xp = d; state.detail = null; state.error = ''; render(); }
    });
    host.cleanup.push(off);
  } catch { /* sem tempo real: a página continua com os dados carregados */ }

  const onKey = (e) => { if (e.key === 'Escape' && state.detail) { state.detail = null; state.error = ''; render(); } };
  addEventListener('keydown', onKey);
  host.cleanup.push(() => removeEventListener('keydown', onKey));
  host.cleanup.push(stopPetAnim);

  const onPetsClick = async (e) => {
    const openBtn = e.target.closest('[data-pet-open]');
    if (openBtn) {
      const pet = petById(openBtn.dataset.petOpen);
      if (!pet || !canEquip(pet, model().level)) return; // bloqueado: não abre
      state.detail = pet; state.error = ''; render();
      return;
    }
    if (e.target.closest('[data-pet-close]') || (state.detail && e.target.classList?.contains('pets__modal'))) {
      state.detail = null; state.error = ''; render();
      return;
    }
    const equipBtn = e.target.closest('[data-pet-equip]');
    if (equipBtn && !state.saving) {
      const pet = petById(equipBtn.dataset.petEquip);
      const m = model();
      if (!pet || pet.id === m.equipped.id) return;
      state.saving = true; state.error = ''; render();
      try {
        await equipPet({ pet, level: m.level, uid: user.uid });
        xp = { ...(xp || {}), equippedPetId: pet.id }; // só muda o local após gravar
        state.detail = null;
      } catch {
        state.error = 'Não foi possível equipar o pet. Tente novamente.';
      }
      state.saving = false;
      if (current()) render();
    }
  };
  // $app persiste entre rotas: remove o listener da montagem anterior para
  // não acumular (cada montagem tem seu próprio estado).
  if ($app.__petsClick) $app.removeEventListener('click', $app.__petsClick);
  $app.addEventListener('click', onPetsClick);
  $app.__petsClick = onPetsClick;
  host.cleanup.push(() => { $app.removeEventListener('click', onPetsClick); if ($app.__petsClick === onPetsClick) delete $app.__petsClick; });
}
