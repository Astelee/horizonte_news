// Mais Lidas — espelha lib/screens/most_read_screen.dart.
// O ranking usa as views reais (post_views.totalViews, que o app já grava)
// e a contagem de comentários por post. O Worker /portal-feed.json?tipo=mais
// devolve no máximo 6 posts e sem contagem — por isso a página dedicada usa
// fetchMostReadWithViews (REST direto, até 20) e preenche os comentários de
// forma progressiva via SDK; se a contagem falhar, mostra só as views.
import { fetchMostReadWithViews } from './api.js';
import * as F from './firebase.js';
import { esc, postPath, picture } from './render.js';

// Mesmas cores de medalha do pódio do ranking (ranking.js MEDAL_COLORS).
export const MEDAL_COLORS = ['#FFD700', '#B0BEC5', '#CD7F32'];

export function formatViews(n) {
  return new Intl.NumberFormat('pt-BR').format(Math.max(0, Math.trunc(Number(n) || 0)));
}

/** Ordena por views desc (empate mantém a ordem de entrada, como o
 *  sort estável do app) e atribui position 1..N + medalha do Top 3.
 *  Entrada: [{post, views, comments?}]. Saída: [{post, views, comments, position, medal}]. */
export function mostReadModel(items) {
  const list = (Array.isArray(items) ? items : [])
    .map((x, i) => ({ post: x?.post, views: Math.max(0, Number(x?.views) || 0), comments: x?.comments, _i: i }))
    .filter((x) => x.post);
  list.sort((a, b) => b.views - a.views || a._i - b._i);
  return list.map(({ post, views, comments, _i }, i) => ({
    post, views, comments,
    position: i + 1,
    medal: i < 3 ? MEDAL_COLORS[i] : null,
  }));
}

const CROWN_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 8.5 6.5 11 9 5.5 12 10l3-4.5L17.5 11 21 8.5 19 17H5L3 8.5Z"/></svg>';
const FLAME_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2s5.5 4.6 5.5 9.5a5.5 5.5 0 0 1-11 0c0-2.1 1-3.7 1-3.7S8.6 9.4 9.8 9.4C9.8 6.2 12 2 12 2Z"/></svg>';

/** Tile de uma posição do ranking. `comments` ausente/null = mostra só as
 *  views (a contagem chega depois, de forma progressiva). */
export function mostReadTileHtml({ post, views, comments }, position) {
  const pos = Math.max(1, Math.trunc(Number(position) || 1));
  const medal = pos <= 3 ? MEDAL_COLORS[pos - 1] : null;
  const viewsTxt = `${formatViews(views)} ${Number(views) === 1 ? 'visualização' : 'visualizações'}`;
  const commentsTxt = comments == null ? ''
    : ` · ${formatViews(comments)} ${Number(comments) === 1 ? 'comentário' : 'comentários'}`;
  const badge = pos === 1
    ? `<span class="mr__badge mr__badge--crown" aria-label="1º lugar">${CROWN_SVG}</span>`
    : `<span class="mr__badge" aria-label="${pos}º lugar">${pos}</span>`;
  return `<li class="mr__item${pos <= 3 ? ' is-top3' : ''}" data-post-id="${esc(post.id)}"${medal ? ` style="--medal:${medal}"` : ''}>
    <a href="${postPath(post)}" data-link>
      ${badge}
      <span class="mr__thumb">${post.cover ? picture(post.cover, post.title, { w: 200, sizes: '76px' }) : '<span class="mr__thumb--empty" aria-hidden="true">HN</span>'}${post.video ? '<span class="play play--sm" aria-label="Vídeo"></span>' : ''}</span>
      <span class="mr__txt">
        ${post.category ? `<span class="badge">${esc(post.category)}</span>` : ''}
        <span class="mr__title">${esc(post.title)}</span>
        <span class="mr__meta">${esc(viewsTxt)}<span data-comments-for="${esc(post.id)}">${esc(commentsTxt)}</span></span>
      </span>
      <span class="mr__chev" aria-hidden="true">›</span>
    </a></li>`;
}

// ── Contagem de comentários (SDK, como comments.js via sdkHandles) ─────────
// Igual ao app (most_read_screen.dart): raízes + Σ repliesCount de cada raiz.
// Via sdkHandles() (como comments.js): firebase.js continua sem expor
// getDocs direto. Falha = null e o tile fica só com as views.
let sdkCache = null;
async function sdk() {
  if (!sdkCache) sdkCache = await F.sdkHandles();
  return sdkCache;
}
async function fetchCommentCount(postId) {
  try {
    const { db, fsM } = await sdk();
    const snap = await fsM.getDocs(
      fsM.query(fsM.collection(db, 'comments', postId, 'postComments')));
    let total = 0;
    for (const d of snap.docs) {
      const data = d.data() || {};
      total += 1 + (Number(data.repliesCount) || 0);
    }
    return total;
  } catch { return null; }
}

// ── Página ──────────────────────────────────────────────────────────────────
export const MOSTREAD_CSS = `
.mr__head{display:flex;align-items:center;gap:10px;margin:4px 0 4px}
.mr__head h1{font-size:20px;margin:0}
.mr__flame{color:#ff8a00;display:grid;place-items:center;filter:drop-shadow(0 0 8px rgba(255,138,0,.45))}
.mr__flame svg{width:22px;height:22px}
.mr__sub{color:var(--muted,#999);font-size:13px;margin:0 0 18px}
.mr__list{list-style:none;margin:0;padding:0;display:grid;gap:12px}
.mr__item a{display:flex;align-items:flex-start;gap:12px;padding:12px;border-radius:18px;border:1px solid rgba(255,255,255,.06);background:#131313;text-decoration:none;color:inherit}
.mr__item.is-top3 a{border-color:color-mix(in srgb,var(--medal,#ff8a00) 35%,transparent);background:linear-gradient(135deg,#161310,#0e0c0a)}
.mr__badge{flex:none;width:40px;height:40px;border-radius:50%;display:grid;place-items:center;font-weight:900;font-size:15px;color:#fff;background:var(--medal,#ff8a00)}
.mr__badge svg{width:18px;height:16px;color:#fff}
.mr__item:not(.is-top3) .mr__badge{background:#222;color:#ccc}
.mr__thumb{position:relative;flex:none;width:76px;height:76px;border-radius:12px;overflow:hidden;background:rgba(255,255,255,.04)}
.mr__thumb img{width:100%;height:100%;object-fit:cover;display:block}
.mr__thumb--empty{display:grid;place-items:center;width:100%;height:100%;color:#555;font-weight:800;font-size:13px}
.mr__txt{flex:1;min-width:0;display:grid;gap:6px;align-content:start}
.mr__txt .badge{justify-self:start}
.mr__title{font-size:13.5px;font-weight:600;line-height:1.3;color:rgba(255,255,255,.85);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.mr__item.is-top3 .mr__title{color:#fff;font-weight:700}
.mr__meta{font-size:11px;color:var(--muted,#999)}
.mr__meta [data-comments-for]{color:rgba(255,255,255,.55)}
.mr__chev{color:rgba(255,255,255,.25);font-size:18px;line-height:1}
`;

let cssInjected = false;
function ensureCss() {
  if (cssInjected || document.getElementById('mostread-css')) { cssInjected = true; return; }
  const style = document.createElement('style');
  style.id = 'mostread-css';
  style.textContent = MOSTREAD_CSS;
  document.head.appendChild(style);
  cssInjected = true;
}

const EMPTY_HTML = `<div class="empty"><h2>Ainda não há leituras suficientes</h2>
  <p>O ranking aparece assim que alguém ler ou comentar uma notícia.</p></div>`;
const ERROR_HTML = `<div class="empty"><h2>Não foi possível carregar as mais lidas</h2>
  <p>Verifique sua conexão e tente novamente.</p><button class="btn" data-retry>Tentar novamente</button></div>`;

/** Monta a tela /mais-lidas em host.$app. Pública. Devolve cleanup. */
export function mountMostReadPage(host) {
  const { $app, setMeta, current } = host;
  setMeta({ title: 'Mais Lidas', path: '/mais-lidas', robots: 'index,follow' });
  ensureCss();
  let dead = false;
  $app.innerHTML = `<div class="wrap narrow"><div class="mr__head"><span class="mr__flame" aria-hidden="true">${FLAME_SVG}</span><h1>Mais Lidas</h1></div>
    <p class="mr__sub">As notícias mais lidas do Horizonte News.</p>
    <div class="skel skel--row"></div><div class="skel skel--row"></div><div class="skel skel--row"></div>
    <div class="skel skel--row"></div><div class="skel skel--row"></div><div class="skel skel--row"></div></div>`;

  fetchMostReadWithViews(20).then((items) => {
    if (dead || !current()) return;
    const model = mostReadModel(items);
    if (!model.length) {
      $app.innerHTML = `<div class="wrap narrow"><div class="mr__head"><span class="mr__flame" aria-hidden="true">${FLAME_SVG}</span><h1>Mais Lidas</h1></div>${EMPTY_HTML}</div>`;
      return;
    }
    $app.innerHTML = `<div class="wrap narrow"><div class="mr__head"><span class="mr__flame" aria-hidden="true">${FLAME_SVG}</span><h1>Mais Lidas</h1></div>
      <p class="mr__sub">As ${model.length} notícias mais lidas do Horizonte News.</p>
      <ol class="mr__list">${model.map((x) => mostReadTileHtml(x, x.position)).join('')}</ol></div>`;
    // Comentários de forma progressiva: cada contagem atualiza o próprio
    // tile quando chega; se falhar, o tile fica só com as views.
    for (const { post } of model) {
      fetchCommentCount(post.id).then((count) => {
        if (dead || !current() || count == null) return;
        const el = $app.querySelector(`[data-comments-for="${CSS.escape(post.id)}"]`);
        if (el) el.textContent = ` · ${formatViews(count)} ${count === 1 ? 'comentário' : 'comentários'}`;
      });
    }
  }).catch(() => {
    if (dead || !current()) return;
    $app.innerHTML = `<div class="wrap narrow"><div class="mr__head"><span class="mr__flame" aria-hidden="true">${FLAME_SVG}</span><h1>Mais Lidas</h1></div>${ERROR_HTML}</div>`;
  });

  return () => { dead = true; };
}
