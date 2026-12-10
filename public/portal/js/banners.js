// Banners da home — espelham o app (lib/widgets/breaking_news_banner.dart
// e lib/widgets/xp_event_banner.dart). ES module, sem dependências de DOM no
// topo: as funções puras são testáveis em Node; só o HTML é montado aqui e
// o CSS vive em public/portal/css/portal.css (o pré-render do Worker usa
// as mesmas classes, então o CSS não pode ser injetado por JS).
import { esc, postPath } from './render.js';
import { isXpEventActive, xpEventConfig, xpEventTitle, xpEventUntilText } from './api.js';

// ── Banner urgente (PLANTÃO) ──────────────────────────────────────────────
// O app (home_screen.dart:122-141) pega a PRIMEIRA notícia do feed
// carregado (12 mais recentes) cuja categoria seja 'urgente' ou 'plantão'
// — só toLowerCase, COM acento ('plantao' não casa) e sem filtro de idade.
// O portal faz o mesmo: filtra em memória os 12 PRIMEIROS do feed. NÃO
// consultar por categoria com orderBy: não existe índice composto para
// isso e o Worker já devolve o feed ordenado por data.
export const URGENT_CATEGORIES = ['urgente', 'plantão'];
export const URGENT_FEED_WINDOW = 12;

export function isUrgentPost(p) {
  const c = String(p?.category || p?.categoria || '').toLowerCase();
  return URGENT_CATEGORIES.includes(c);
}

/** Primeira notícia urgente/plantão entre as 12 mais recentes, ou null. */
export function findUrgentPost(feed) {
  const list = Array.isArray(feed) ? feed : [];
  return list.slice(0, URGENT_FEED_WINDOW).find(isUrgentPost) || null;
}

const MEGAPHONE_SVG = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M3 11v2a1 1 0 0 0 1 1h2l3.2 3.8a1 1 0 0 0 1.6-.8V7a1 1 0 0 0-1.6-.8L6 10H4a1 1 0 0 0-1 1Zm14.5-.5a3.5 3.5 0 0 0-2-3.15v6.3a3.5 3.5 0 0 0 2-3.15Zm-2-6.1v2.1a5.5 5.5 0 0 1 0 11v2.1a7.5 7.5 0 0 0 0-15.2Z"/></svg>';
const BOLT_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M13 2 4.5 13.5H11L9.5 22 19 10h-6.5L13 2Z"/></svg>';

/** Banner de plantão — link para a matéria (o toque abre a matéria, como
 *  no app). Sem post urgente, devolve '' (o banner some, como no app). */
export function urgentBannerHtml(post) {
  if (!post) return '';
  return `<a class="breaking-banner" href="${esc(postPath(post))}" data-link>`
    + `<span class="breaking-banner__bar" aria-hidden="true"></span>`
    + `<span class="breaking-banner__icon" aria-hidden="true">${MEGAPHONE_SVG}</span>`
    + `<span class="breaking-banner__body"><span class="breaking-banner__label"><span class="breaking-banner__dot" aria-hidden="true"></span>PLANTÃO · URGENTE</span>`
    + `<span class="breaking-banner__title">${esc(post.title || '')}</span></span>`
    + `<span class="breaking-banner__chev" aria-hidden="true">›</span></a>`;
}

// ── Banner de evento de XP ────────────────────────────────────────────────
// Mesmo texto do app: "Leia, comente, compartilhe e fique online para
// ganhar {m}x XP — {até}". Check-in, curtidas recebidas e recompensas de
// missão NÃO entram no evento (só o servidor aplica o multiplicador — o
// Worker xp.js já faz isso). Sem evento ativo, devolve ''.
export function xpEventBannerHtml(cfg, now = Date.now()) {
  const c = xpEventConfig(cfg);
  if (!isXpEventActive(c, now)) return '';
  const m = c.multiplier;
  return `<div class="xp-event-banner" role="status">`
    + `<span class="xp-event-banner__icon" aria-hidden="true">${BOLT_SVG}</span>`
    + `<span class="xp-event-banner__body"><strong class="xp-event-banner__title">${esc(xpEventTitle(m))}</strong>`
    + `<span class="xp-event-banner__sub">Leia, comente, compartilhe e fique online para ganhar ${m}x XP — ${esc(xpEventUntilText(c, now))}</span></span></div>`;
}
