// Contagem de visualizações do portal (anônima, sem login).
//
//   POST /v1/views { postId, visitorId }
//
// Grava na MESMA coleção `post_views` que o app usa (totalViews,
// uniqueViewers, lastViewedAt + subcoleção `viewers`), então o
// "Mais acessadas" (feed tipo=mais) passa a refletir o portal também —
// sem sistema paralelo e sem mudar o formato que o app já grava/lê.
//
// Dedupe: 1 view por visitante por post a cada 24 h (o app conta 1 por
// usuário por post para sempre; o portal usa 24 h porque o visitante é
// anônimo e o id dele vive no navegador). O visitante é um id aleatório
// gerado no portal e guardado em localStorage — nunca e-mail, uid ou IP.
// Robôs (Googlebot, prévia do WhatsApp etc.) não contam: eles nem
// executam o JavaScript do portal, e o User-Agent é conferido aqui.

import { HttpError, requireDocId } from './util.js';

/** 1 view por visitante por post a cada 24 h. */
export const VIEW_COOLDOWN_MS = 24 * 3600 * 1000;

/** Id de visitante: o UUID que o portal gera e guarda no navegador.
 *  Exportado para a contagem de visitantes do site (visit.js) usar a
 *  MESMA validação — um id que vale para views vale para visitas. */
export const VISITOR_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;

/** Robôs e buscadores + prévia de redes sociais e rastreadores de IA. */
const BOT_RE = /bot|crawl|spider|slurp|facebookexternalhit|twitterbot|whatsapp|telegrambot|linkedinbot|pinterest|redditbot|applebot|googlebot|bingbot|yandex|duckduck|baidu|sogou|exabot|semrush|ahrefs|mj12bot|dotbot|petalbot|bytespider|gptbot|claudebot|chatgpt|ia_archiver/i;

/** Sem User-Agent ou com cara de robô: não conta (sem tocar no Firestore). */
export function isBot(userAgent) {
  if (typeof userAgent !== 'string' || !userAgent.trim()) return true;
  return BOT_RE.test(userAgent);
}

/** Milissegundos de um valor de data do Firestore (Date, ISO, número ou
 *  {seconds}). Exportado para a contagem de visitantes (visit.js) ler
 *  lastSeenAt com a mesma conversão. */
export function toMs(value) {
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'string' || typeof value === 'number') {
    const ms = Date.parse(value);
    return Number.isNaN(ms) ? 0 : ms;
  }
  if (value && typeof value === 'object' && typeof value.seconds === 'number') return value.seconds * 1000;
  return 0;
}

export function createViewHandlers({ fs, now = () => Date.now() }) {
  /** Post publicado em `noticias` ou 404 (mesma regra do XP de leitura). */
  async function requirePublishedPost(postId) {
    const post = await fs.get(`noticias/${postId}`);
    if (!post || post.status !== 'publicado') throw new HttpError(404, 'not_found', 'Matéria não encontrada.');
    return post;
  }

  return {
    /** Body: { postId, visitorId }. `userAgent` vem do cabeçalho da requisição. */
    async record(body, userAgent) {
      if (isBot(userAgent)) return { ok: true, counted: false, reason: 'bot', totalViews: null };
      const postId = requireDocId(body.postId, 'postId');
      const visitorId = typeof body.visitorId === 'string' && VISITOR_ID_RE.test(body.visitorId)
        ? body.visitorId
        : null;
      if (!visitorId) throw new HttpError(400, 'invalid_request', 'Campo inválido: visitorId');
      const post = await requirePublishedPost(postId);

      const viewsPath = `post_views/${postId}`;
      const viewerPath = `post_views/${postId}/viewers/${visitorId}`;
      const nowMs = now();
      let counted = false;
      let totalViews = null;
      try {
        const result = await fs.runTransaction([viewsPath, viewerPath], (docs) => {
          const views = docs[viewsPath];
          const viewer = docs[viewerPath];
          totalViews = Number(views?.totalViews) || 0;
          // Dentro do intervalo: não conta de novo (nem mexe no lastViewedAt).
          if (viewer && nowMs - toMs(viewer.lastViewedAt) < VIEW_COOLDOWN_MS) return null;
          counted = true;
          totalViews += 1;
          const uniqueViewers = (Number(views?.uniqueViewers) || 0) + (viewer ? 0 : 1);
          const viewsData = {
            postId, postTitle: post.titulo || '', totalViews, uniqueViewers, lastViewedAt: new Date(nowMs),
          };
          const writes = [
            views
              ? { type: 'update', path: viewsPath, data: viewsData, mustExist: true }
              : { type: 'create', path: viewsPath, data: viewsData },
          ];
          writes.push(viewer
            ? { type: 'update', path: viewerPath, data: { lastViewedAt: new Date(nowMs) } }
            : {
              type: 'create',
              path: viewerPath,
              data: {
                userId: visitorId, postId, postTitle: post.titulo || '',
                firstViewedAt: new Date(nowMs), lastViewedAt: new Date(nowMs),
              },
            });
          return writes;
        });
        if (!result.committed) {
          return { ok: true, counted: false, reason: 'cooldown', totalViews };
        }
        return { ok: true, counted: true, reason: null, totalViews };
      } catch (e) {
        // Corrida: outro pedido criou o viewer primeiro (create com exists:false).
        if (e instanceof HttpError && e.status === 409) {
          const cur = await fs.get(viewsPath).catch(() => null);
          return { ok: true, counted: false, reason: 'already_counted', totalViews: Number(cur?.totalViews) || 0 };
        }
        throw e;
      }
    },
  };
}
