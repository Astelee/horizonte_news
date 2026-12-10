// Favoritos do portal — espelha lib/screens/favorites_screen.dart +
// lib/providers/favorites_provider.dart + lib/services/favorites_service.dart.
// No app os favoritos são SÓ LOCAIS (SharedPreferences, sem sincronizar com
// o servidor); no portal o equivalente é o localStorage, sem backend —
// nenhuma coleção, nenhum endpoint, nenhuma rede aqui. O módulo não exige
// login: os salvos são do aparelho, como no app.
// ES module, sem dependências de DOM no topo: as funções puras são testáveis
// em Node; só mountFavoritesPage / paintFavoriteButtons tocam o DOM.
import { esc, row } from './render.js';

/** Chave do localStorage (o app usa 'horizonte_news_favorites' no SharedPreferences). */
export const FAVORITES_KEY = 'hn:favorites';
/** Teto do resumo guardado no snapshot (o app guarda o PostModel inteiro; o portal guarda só o necessário). */
export const SUMMARY_MAX = 200;

const storageOf = (storage) => storage
  || (typeof localStorage !== 'undefined' ? localStorage : null);

const cleanStr = (v, max = 0) => {
  const s = typeof v === 'string' ? v.trim() : '';
  return max > 0 && s.length > max ? s.slice(0, max).trimEnd() : s;
};

/** Recorta só os campos do snapshot, com strings aparadas e resumo até 200
 *  chars. Nunca inclui o conteúdo integral nem dados sensíveis. */
export function postSnapshot(post) {
  if (!post || typeof post !== 'object') return null;
  const id = cleanStr(post.id);
  if (!id) return null;
  return {
    id,
    title: cleanStr(post.title),
    summary: cleanStr(post.summary, SUMMARY_MAX),
    category: cleanStr(post.category),
    cover: cleanStr(post.cover),
    publishedAt: cleanStr(post.publishedAt),
    author: cleanStr(post.author),
    video: cleanStr(post.video),
  };
}

/** Lê os salvos do storage. JSON corrompido, formato inválido ou entrada sem
 *  id válido → [] (o app reinicializa de forma segura no mesmo caso). */
export function loadFavorites(storage) {
  const s = storageOf(storage);
  if (!s) return [];
  let raw;
  try { raw = s.getItem(FAVORITES_KEY); } catch { return []; }
  if (!raw) return [];
  let parsed;
  try { parsed = JSON.parse(raw); } catch { return []; }
  if (!Array.isArray(parsed)) return [];
  const out = [];
  for (const item of parsed) {
    const snap = postSnapshot(item);
    if (snap && !out.some((x) => x.id === snap.id)) out.push(snap);
  }
  return out;
}

/** Grava a lista (já recortada para snapshots). Falha de escrita não estoura. */
export function saveFavorites(storage, list) {
  const s = storageOf(storage);
  if (!s) return false;
  const clean = (Array.isArray(list) ? list : [])
    .map((item) => postSnapshot(item)).filter(Boolean);
  try {
    s.setItem(FAVORITES_KEY, JSON.stringify(clean));
    return true;
  } catch { return false; }
}

/** Verdadeiro quando o post já está salvo. */
export function isFavorite(list, postId) {
  if (!postId) return false;
  return (Array.isArray(list) ? list : []).some((p) => p && p.id === postId);
}

/** Quantidade de salvos. */
export function favoritesCount(list) {
  return Array.isArray(list) ? list.length : 0;
}

/** Alterna o favorito (puro, sem tocar o storage): adiciona o snapshot no
 *  fim se não existe, remove se existe; nunca duplica; ignora post sem id.
 *  Devolve a lista nova — a original não é alterada. */
export function toggleFavorite(list, post) {
  const rows = Array.isArray(list) ? [...list] : [];
  const snap = postSnapshot(post);
  if (!snap) return rows;
  const idx = rows.findIndex((p) => p && p.id === snap.id);
  if (idx >= 0) rows.splice(idx, 1);
  else rows.push(snap);
  return rows;
}

// ── Botão de marcador (página da matéria) ──────────────────────────────────

const BOOKMARK_SVG = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"'
  + ' fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round">'
  + '<path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4.5L5 21V4a1 1 0 0 1 1-1z"/></svg>';

/** Botão de marcador para a página da matéria. O estado visual (salvo/não
 *  salvo) vive na classe .is-fav; o CSS preenche o ícone quando salvo. */
export function favoriteButtonHtml(post, isFav) {
  const id = post && post.id ? String(post.id) : '';
  const saved = Boolean(isFav);
  return `<button type="button" class="fav-btn${saved ? ' is-fav' : ''}" data-fav`
    + ` data-post-id="${esc(id)}" aria-pressed="${saved ? 'true' : 'false'}"`
    + ` aria-label="${saved ? 'Remover dos salvos' : 'Salvar notícia'}">${BOOKMARK_SVG}</button>`;
}

/** Repinta todos os [data-fav] dentro de root conforme o estado atual. */
export function paintFavoriteButtons(root, storage) {
  const scope = root || (typeof document !== 'undefined' ? document : null);
  if (!scope || typeof scope.querySelectorAll !== 'function') return;
  const favs = loadFavorites(storage);
  for (const btn of scope.querySelectorAll('[data-fav]')) {
    const saved = isFavorite(favs, btn.getAttribute('data-post-id'));
    btn.classList.toggle('is-fav', saved);
    btn.setAttribute('aria-pressed', saved ? 'true' : 'false');
    btn.setAttribute('aria-label', saved ? 'Remover dos salvos' : 'Salvar notícia');
  }
}

/** Alterna o favorito de um post, grava e repinta os botões da página.
 *  Devolve true quando o post ficou salvo, false quando foi removido ou
 *  quando o post não tem id. */
export function toggleFavoriteForPost(post, storage) {
  const snap = postSnapshot(post);
  if (!snap) return false;
  const next = toggleFavorite(loadFavorites(storage), snap);
  saveFavorites(storage, next);
  paintFavoriteButtons(typeof document !== 'undefined' ? document : null, storage);
  return isFavorite(next, snap.id);
}

// ── Página de salvos ────────────────────────────────────────────────────────

/** Estilos da página de salvos e do botão de marcador (variáveis do portal). */
export const FAVORITES_CSS = `
.favorites{max-width:var(--max);margin:0 auto;padding:var(--pad)}
.favorites__head{margin:4px 0 16px}
.favorites__head h1{font-size:22px;margin:0 0 4px}
.favorites__head p{color:var(--tx2);margin:0}
.favorites__list{display:flex;flex-direction:column;gap:12px}
.fav-item{position:relative}
.fav-item .row{padding-right:44px}
.fav-item__remove{position:absolute;top:10px;right:10px;width:32px;height:32px;border-radius:999px;
  border:1px solid var(--line);background:var(--card);color:var(--tx2);font-size:18px;line-height:1;
  cursor:pointer;display:flex;align-items:center;justify-content:center}
.fav-item__remove:hover{color:var(--or);border-color:var(--or)}
.favorites__empty{text-align:center;padding:48px 24px;color:var(--tx2)}
.favorites__empty svg{color:var(--mute);margin-bottom:16px}
.favorites__empty h2{color:var(--tx);font-size:18px;margin:0 0 8px}
.favorites__empty p{margin:0}
.fav-btn{background:none;border:0;padding:8px;color:var(--tx2);cursor:pointer;line-height:0;border-radius:999px}
.fav-btn:hover{color:var(--tx)}
.fav-btn svg{fill:none}
.fav-btn.is-fav{color:var(--or)}
.fav-btn.is-fav svg{fill:var(--or)}
`;

const EMPTY_ICON = '<svg viewBox="0 0 24 24" width="64" height="64" aria-hidden="true"'
  + ' fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round">'
  + '<path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4.5L5 21V4a1 1 0 0 1 1-1z"/></svg>';

/** Injeta o <style id="favorites-css"> uma única vez. */
export function ensureFavoritesCss(doc) {
  const d = doc || (typeof document !== 'undefined' ? document : null);
  if (!d || d.getElementById('favorites-css')) return;
  const style = d.createElement('style');
  style.id = 'favorites-css';
  style.textContent = FAVORITES_CSS;
  d.head.appendChild(style);
}

function favoritesHtml(list) {
  const head = `<header class="favorites__head"><h1>NOTÍCIAS SALVAS</h1>`
    + `<p>${list.length} ${list.length === 1 ? 'notícia salva' : 'notícias salvas'}</p></header>`;
  if (!list.length) {
    return `<section class="favorites">${head}<div class="favorites__empty">${EMPTY_ICON}`
      + `<h2>Você ainda não salvou nenhuma notícia.</h2>`
      + `<p>Toque no ícone de marcador nas notícias para guardá-las aqui.</p></div></section>`;
  }
  const items = list.map((p) => `<div class="fav-item">${row(p)}`
    + `<button type="button" class="fav-item__remove" data-fav-remove="${esc(p.id)}"`
    + ` aria-label="Remover dos salvos">×</button></div>`).join('');
  return `<section class="favorites">${head}<div class="favorites__list">${items}</div></section>`;
}

/** Monta a página de salvos em host. NÃO exige login (favoritos são do
 *  aparelho, como no app). Clicar num item navega para a matéria (o link
 *  data-link do row()); o botão × de cada item remove o salvo e redesenha.
 *  Devolve o cleanup (remove o listener). */
export function mountFavoritesPage(host, { storage } = {}) {
  if (!host) return () => {};
  ensureFavoritesCss(typeof document !== 'undefined' ? document : null);
  const render = () => { host.innerHTML = favoritesHtml(loadFavorites(storage)); };
  const onClick = (ev) => {
    const btn = ev.target && ev.target.closest ? ev.target.closest('[data-fav-remove]') : null;
    if (!btn || !host.contains(btn)) return;
    ev.preventDefault();
    const id = btn.getAttribute('data-fav-remove');
    saveFavorites(storage, toggleFavorite(loadFavorites(storage), { id }));
    render();
  };
  host.addEventListener('click', onClick);
  render();
  return () => host.removeEventListener('click', onClick);
}
