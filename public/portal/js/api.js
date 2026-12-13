// Acesso de leitura ao Firestore via REST (sem SDK, para o portal ficar leve).
import { CONFIG } from './config.js';

const { projectId, apiKey } = CONFIG.firebase;
const ROOT = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`;
const KEY = `key=${encodeURIComponent(apiKey)}`;
const PUBLISHED = 'publicado';

// Campos usados em listas (sem o texto completo, para pesar menos).
const LIST_FIELDS = ['titulo', 'resumo', 'categoria', 'capaUrl', 'capaLegenda', 'capaAspectRatio', 'videoUrl',
  'publicadoEm', 'criadoEm', 'autorNome', 'status', 'patrocinado', 'patrocinador'];

export class ApiError extends Error {}

/** Quadro do vídeo como imagem (mesmo método do app): .../video/upload/so_1/.../arq.jpg */
export function videoThumb(url, second = 1) {
  if (!url || !/^https:\/\/res\.cloudinary\.com\//i.test(url) || !url.includes('/video/upload/')) return '';
  const noQuery = url.split('?')[0];
  const out = noQuery.replace('/video/upload/', `/video/upload/so_${second}/`);
  return out.replace(/\.[A-Za-z0-9]+$/, '') + '.jpg';
}

// URL de reprodução do vídeo na web: o app grava vídeos em HEVC (hvc1) no
// Cloudinary e o Chrome não decodifica HEVC — o player ficava em 0:00 com
// "Não foi possível abrir a mídia". Na web pedimos a variante H.264
// (transformação `vc_h264`), que o Cloudinary gera na hora; a URL original
// continua intacta nos dados e no app. Só vídeos .mp4 do Cloudinary mudam.
export function webVideoUrl(url) {
  if (!url || typeof url !== 'string') return '';
  if (!/^https:\/\/res\.cloudinary\.com\//i.test(url) || !url.includes('/video/upload/')) return url;
  const [noQuery, ...rest] = url.split('?');
  if (!/\.mp4$/i.test(noQuery)) return url;
  if (/\/video\/upload\/[^/]*vc_h264/.test(noQuery)) return url;
  const out = noQuery.replace('/video/upload/', '/video/upload/vc_h264/');
  return rest.length ? out + '?' + rest.join('?') : out;
}

// ── Conversão de valores do Firestore ───────────────────────────────────────
function fromValue(v) {
  if (!v) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromValue);
  if ('mapValue' in v) return fromFields(v.mapValue.fields || {});
  return null;
}
function fromFields(fields) {
  const o = {};
  for (const [k, v] of Object.entries(fields)) o[k] = fromValue(v);
  return o;
}
function fromDoc(d) {
  return { id: d.name.split('/').pop(), ...fromFields(d.fields || {}) };
}

export function toPost(raw) {
  const cat = raw.categoria || (Array.isArray(raw.categorias) ? raw.categorias[0] : '') || '';
  return {
    id: raw.id,
    title: (raw.titulo || '').trim(),
    summary: (raw.resumo || '').trim(),
    content: raw.conteudo || '',
    category: cat,
    cover: raw.capaUrl || videoThumb(raw.videoUrl),
    // Legenda da foto de capa (campo `capaLegenda` no doc da notícia; ausente
    // em matérias antigas = sem legenda). Preenchida pelo Firebase Console
    // até o editor do app ganhar o campo.
    caption: (raw.capaLegenda || '').trim(),
    coverRatio: typeof raw.capaAspectRatio === 'number' ? raw.capaAspectRatio : null,
    gallery: Array.isArray(raw.galeria) ? raw.galeria.filter(Boolean) : [],
    video: webVideoUrl(raw.videoUrl || ''),
    blocks: (Array.isArray(raw.blocos) ? raw.blocos : []).filter(Boolean)
      .map((b) => (b.tipo === 'video' ? { ...b, url: webVideoUrl(b.url || '') } : b)),
    music: raw.musica?.url ? raw.musica : null,
    author: raw.autorNome || '',
    publishedAt: raw.publicadoEm || raw.criadoEm || null,
    updatedAt: raw.atualizadoEm || null,
    words: Array.isArray(raw.palavrasBusca) ? raw.palavrasBusca : [],
    status: raw.status || '',
    sponsored: raw.patrocinado === true,
    sponsor: raw.patrocinado === true ? String(raw.patrocinador || '') : '',
  };
}

// ── Cache local (sessionStorage) ────────────────────────────────────────────
function cacheGet(k) {
  try {
    const s = sessionStorage.getItem('hn:' + k);
    if (!s) return null;
    const { t, v } = JSON.parse(s);
    return Date.now() - t > CONFIG.cacheSeconds * 1000 ? null : v;
  } catch { return null; }
}
function cacheSet(k, v) {
  try { sessionStorage.setItem('hn:' + k, JSON.stringify({ t: Date.now(), v })); } catch { /* cheio */ }
}
async function cached(key, loader) {
  const hit = cacheGet(key);
  if (hit) return hit;
  const val = await loader();
  cacheSet(key, val);
  return val;
}

// ── Requisições ─────────────────────────────────────────────────────────────
async function http(url, body) {
  let res;
  try {
    res = await fetch(url, body
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
      : undefined);
  } catch { throw new ApiError('offline'); }
  if (res.status === 404) return null;
  if (!res.ok) throw new ApiError('http_' + res.status);
  return res.json();
}

const field = (f, op, value) => ({ fieldFilter: { field: { fieldPath: f }, op, value } });
const str = (s) => ({ stringValue: s });

async function runQuery({ filters, orderBy, limit, select, collection = 'noticias' }) {
  const sq = { from: [{ collectionId: collection }], limit };
  if (filters.length) sq.where = filters.length === 1 ? filters[0] : { compositeFilter: { op: 'AND', filters } };
  if (orderBy) sq.orderBy = [{ field: { fieldPath: orderBy }, direction: 'DESCENDING' }];
  if (select) sq.select = { fields: select.map((f) => ({ fieldPath: f })) };
  const rows = await http(`${ROOT}:runQuery?${KEY}`, { structuredQuery: sq });
  return (rows || []).filter((r) => r.document).map((r) => fromDoc(r.document));
}

// ── Feed em cache (Worker do Cloudflare) ────────────────────────────────────
// /portal-feed.json devolve os mesmos dados já prontos e guardados na borda: o Firestore não é lido a
// cada visita (poupa a cota gratuita). Se a rota ainda não existir ou falhar, volta ao Firestore direto.
let workerOk = null; // null = ainda não sei · false = rota inexistente nesta sessão
async function viaWorker(params) {
  if (workerOk === false) return null;
  try {
    const res = await fetch('/portal-feed.json?' + new URLSearchParams(params));
    const type = res.headers.get('content-type') || '';
    if (res.ok && type.includes('application/json')) { workerOk = true; return await res.json(); }
    if (res.status < 500) workerOk = false; // devolveu HTML do site (rota não configurada) ou 4xx
    return null;
  } catch { return null; }
}

// ── API pública ─────────────────────────────────────────────────────────────

/** Notícias publicadas mais recentes. `before` (ISO) = cursor de paginação. */
export async function fetchFeed({ category = '', before = '', limit = CONFIG.pageSize } = {}) {
  const key = `feed:${category}:${before}:${limit}`;
  return cached(key, async () => {
    const w = await viaWorker({ tipo: 'feed', limit, ...(category ? { categoria: category } : {}), ...(before ? { before } : {}) });
    if (Array.isArray(w?.posts)) return w.posts.map(toPost);
    const filters = [field('status', 'EQUAL', str(PUBLISHED))];
    if (category) filters.push(field('categoria', 'EQUAL', str(category)));
    if (before) filters.push(field('publicadoEm', 'LESS_THAN', { timestampValue: before }));
    const docs = await runQuery({ filters, orderBy: 'publicadoEm', limit, select: LIST_FIELDS });
    return docs.map(toPost);
  });
}

/** Uma notícia completa; null se não existir ou não estiver publicada. */
export async function fetchPost(id) {
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(id)) return null;
  return cached(`post:${id}`, async () => {
    const d = await http(`${ROOT}/noticias/${id}?${KEY}`);
    if (!d) return null;
    const post = toPost(fromDoc(d));
    return post.status === PUBLISHED ? post : null;
  });
}

/** Contadores da matéria, como no app: visualizações únicas (post_views/{id}.uniqueViewers) e
 *  comentários = comentários-raiz + respostas (soma de repliesCount). Falha = 0, nunca quebra a leitura. */
export async function fetchPostStats(id) {
  const out = { views: 0, comments: 0 };
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(id)) return out;
  const [v, c] = await Promise.allSettled([
    http(`${ROOT}/post_views/${id}?${KEY}`),
    http(`${ROOT}/comments/${id}:runQuery?${KEY}`, {
      structuredQuery: { from: [{ collectionId: 'postComments' }], select: { fields: [{ fieldPath: 'repliesCount' }] } },
    }),
  ]);
  if (v.status === 'fulfilled' && v.value) out.views = Number(fromDoc(v.value).uniqueViewers) || 0;
  if (c.status === 'fulfilled' && Array.isArray(c.value)) {
    for (const r of c.value) {
      if (!r.document) continue;
      out.comments += 1 + (Number(fromDoc(r.document).repliesCount) || 0);
    }
  }
  return out;
}

/** Busca por palavras, com a mesma normalização do app (sem acento, minúscula). */
export function normalize(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
}
export function tokenize(s) {
  const seen = new Set();
  return normalize(s).split(/[^a-z0-9]+/).filter((w) => w.length >= 2 && !seen.has(w) && seen.add(w));
}
export async function searchPosts(q) {
  const tokens = tokenize(q).slice(0, 10);
  if (!tokens.length) return [];
  return cached(`search:${tokens.join(' ')}`, async () => {
    const docs = await runQuery({
      filters: [
        field('status', 'EQUAL', str(PUBLISHED)),
        field('palavrasBusca', 'ARRAY_CONTAINS_ANY',
          { arrayValue: { values: tokens.map(str) } }),
      ],
      limit: 40,
      select: [...LIST_FIELDS, 'palavrasBusca'],
    });
    return docs.map(toPost)
      .map((p) => ({ p, score: tokens.filter((t) => p.words.includes(t)).length }))
      .sort((a, b) => b.score - a.score || String(b.p.publishedAt).localeCompare(String(a.p.publishedAt)))
      .map((x) => x.p);
  });
}

/** Destaques escolhidos no painel do app (campo `destaque`): até 5, os mais recentes primeiro. */
export async function fetchFeatured() {
  return cached('featured', async () => {
    const w = await viaWorker({ tipo: 'destaque' });
    const byDate = (a, b) => String(b.publishedAt).localeCompare(String(a.publishedAt));
    if (Array.isArray(w?.posts)) return w.posts.map(toPost).sort(byDate).slice(0, 5);
    const docs = await runQuery({
      filters: [field('status', 'EQUAL', str(PUBLISHED)), field('destaque', 'EQUAL', { booleanValue: true })],
      limit: 20, select: LIST_FIELDS,
    });
    return docs.map(toPost).sort(byDate).slice(0, 5);
  });
}

/** Notícias com vídeo (até 24). Sem o Worker, filtra as 60 mais recentes. */
export async function fetchVideos() {
  return cached('videos', async () => {
    const w = await viaWorker({ tipo: 'videos' });
    if (Array.isArray(w?.posts)) return w.posts.map(toPost);
    return (await fetchFeed({ limit: 60 })).filter((p) => p.video).slice(0, 24);
  });
}

/** Mais acessadas: usa os contadores `post_views` que o app já grava. */
export async function fetchMostRead(limit = 6) {
  return cached(`mostread:${limit}`, async () => {
    const w = await viaWorker({ tipo: 'mais' });
    if (Array.isArray(w?.posts)) return w.posts.slice(0, limit).map(toPost);
    const views = await runQuery({ collection: 'post_views', filters: [], orderBy: 'totalViews', limit: limit + 4 });
    if (!views.length) return [];
    const names = views.map((v) => `projects/${projectId}/databases/(default)/documents/noticias/${v.id}`);
    const rows = await http(`${ROOT}:batchGet?${KEY}`, { documents: names, mask: { fieldPaths: LIST_FIELDS } });
    const byId = new Map((rows || []).filter((r) => r.found).map((r) => { const d = fromDoc(r.found); return [d.id, toPost(d)]; }));
    return views.map((v) => byId.get(v.id)).filter((p) => p && p.status === PUBLISHED).slice(0, limit);
  });
}

/** Mais acessadas com a contagem real de views (página dedicada /mais-lidas).
 *  O Worker /portal-feed.json?tipo=mais devolve no máximo 6 posts e sem
 *  contagem — aqui vai direto ao REST, como o fallback de fetchMostRead:
 *  post_views ordenado por totalViews + batchGet em noticias. Devolve
 *  [{post, views}] ordenado por views desc, só publicados. Sem cache: a
 *  página dedicada sempre mostra o ranking atual. */
export async function fetchMostReadWithViews(limit = 20) {
  const views = await runQuery({ collection: 'post_views', filters: [], orderBy: 'totalViews', limit: limit + 4 });
  if (!views.length) return [];
  const names = views.map((v) => `projects/${projectId}/databases/(default)/documents/noticias/${v.id}`);
  const rows = await http(`${ROOT}:batchGet?${KEY}`, { documents: names, mask: { fieldPaths: LIST_FIELDS } });
  const byId = new Map((rows || []).filter((r) => r.found).map((r) => { const d = fromDoc(r.found); return [d.id, toPost(d)]; }));
  return views
    .map((v) => ({ post: byId.get(v.id), views: Number(v.totalViews) || 0 }))
    .filter((x) => x.post && x.post.status === PUBLISHED)
    .slice(0, limit);
}

/** Top 10 público do ranking (via Worker; sem login). null se indisponível.
 *  Não há fallback para o Firestore direto: `users_xp` exige autenticação
 *  (só o Worker, com a conta de serviço, lê o ranking sem login).
 *  force=true ignora o cache local (botão "Atualizar ranking"); o valor novo
 *  continua sendo gravado no cache. */
export async function fetchPublicRanking({ force = false } = {}) {
  if (force) {
    try {
      const res = await fetch('/portal-ranking.json');
      const type = res.headers.get('content-type') || '';
      if (!res.ok || !type.includes('application/json')) return null;
      const data = await res.json();
      const ranking = Array.isArray(data?.ranking) ? data.ranking : null;
      if (ranking) cacheSet('ranking-public', ranking);
      return ranking;
    } catch { return null; }
  }
  return cached('ranking-public', async () => {
    try {
      const res = await fetch('/portal-ranking.json');
      const type = res.headers.get('content-type') || '';
      if (!res.ok || !type.includes('application/json')) return null;
      const data = await res.json();
      return Array.isArray(data?.ranking) ? data.ranking : null;
    } catch { return null; }
  });
}

/** Configuração global do app: aqui só o banner de parceiro (adsBarMode = 'partner'). */
// ── Categorias gerenciáveis (coleção `categories`) ──────────────────────────
// Doc ID = slug, campos {name, slug, order, active}. Lista vazia ou falha de
// rede = null e quem chamou usa o fallback de CONFIG.categories.
const SLUG_RE = /^[a-z0-9-]+$/;

/** Normaliza docs brutos da coleção para [{name, slug}], na ordem de exibição.
 *  Ignora doc sem nome, com slug inválido ou inativo (active === false);
 *  sem `order`, vai para o fim. O doc ID vale como slug quando o campo
 *  `slug` está ausente ou inválido. */
export function normalizeCategories(docs) {
  const list = [];
  for (const d of Array.isArray(docs) ? docs : []) {
    const name = typeof d?.name === 'string' ? d.name.trim() : '';
    const slug = typeof d?.slug === 'string' && SLUG_RE.test(d.slug) ? d.slug
      : typeof d?.id === 'string' && SLUG_RE.test(d.id) ? d.id : '';
    if (!name || !slug || d?.active === false) continue;
    list.push({ name, slug, order: typeof d?.order === 'number' ? d.order : 1e9 });
  }
  return list.sort((a, b) => a.order - b.order).map(({ name, slug }) => ({ name, slug }));
}

export async function fetchCategories() {
  return cached('categories', async () => {
    try {
      const res = await http(`${ROOT}/categories?pageSize=100`);
      const list = normalizeCategories((res?.documents || []).map(fromDoc));
      return list.length ? list : null;
    } catch { return null; }
  });
}

export async function fetchAd() {
  try {
    const w = await cached('ad', () => viaWorker({ tipo: 'ad' }));
    if (w && 'ad' in w) return w.ad;
    const cfg = await fetchAppConfig();
    if (cfg.adsBarMode !== 'partner') return null;
    const image = cfg.adsPartnerImageUrl, link = cfg.adsPartnerLinkUrl;
    if (!/^https:\/\//i.test(image || '') || !/^https?:\/\//i.test(link || '')) return null;
    return { name: cfg.adsPartnerName || 'Parceiro', image, link };
  } catch { return null; }
}

/** Configuração global do app (app_config/global, leitura pública via REST).
 *  Mesma chave de cache ('config') que fetchAd já usava: o documento é o
 *  mesmo. Ausente ou falha de rede = {} (o chamador usa os padrões do app,
 *  ex.: commentsEnabled = true). */
export async function fetchAppConfig() {
  return cached('config', async () => {
    const d = await http(`${ROOT}/app_config/global?${KEY}`);
    return d ? fromFields(d.fields || {}) : {};
  });
}

// ── Evento de XP (app_config/global, campos xpEvent*) ──────────────────────
// Espelha XpEventConfig de lib/services/xp_event_service.dart: enabled
// liga/desliga; multiplier clamp 2..3 (ausente = 2); startsAt ausente =
// vale já; endsAt ausente = sem fim. Timestamps chegam como ISO string
// pelo REST, como Date pelo Worker e como Timestamp/{seconds} pelo SDK —
// todos viram ms aqui. Status: off/scheduled/active/ended, igual ao app.
function xpEventMs(v) {
  if (v == null) return null;
  if (typeof v?.toDate === 'function') { const t = v.toDate().getTime(); return Number.isFinite(t) ? t : null; }
  if (v instanceof Date) return Number.isFinite(v.getTime()) ? v.getTime() : null;
  if (typeof v === 'number') return v;
  if (typeof v === 'object' && typeof v.seconds === 'number') return v.seconds * 1000;
  const t = Date.parse(String(v));
  return Number.isFinite(t) ? t : null;
}

/** Normaliza os campos xpEvent* de app_config/global para um objeto único
 *  ({enabled, multiplier, startsAt, endsAt} em ms ou null). */
export function xpEventConfig(cfg = {}) {
  const raw = Number(cfg?.xpEventMultiplier);
  const multiplier = Number.isFinite(raw) ? Math.min(3, Math.max(2, Math.trunc(raw))) : 2;
  return {
    enabled: cfg?.xpEventEnabled === true,
    multiplier,
    startsAt: xpEventMs(cfg?.xpEventStartsAt),
    endsAt: xpEventMs(cfg?.xpEventEndsAt),
  };
}

export function xpEventStatus(cfg, now = Date.now()) {
  const c = cfg && typeof cfg === 'object' && 'enabled' in cfg ? cfg : xpEventConfig(cfg);
  if (!c.enabled) return 'off';
  if (c.startsAt != null && now < c.startsAt) return 'scheduled';
  if (c.endsAt != null && now >= c.endsAt) return 'ended';
  return 'active';
}

/** true só durante o evento (o banner do app só aparece nesse estado). */
export function isXpEventActive(cfg, now = Date.now()) {
  return xpEventStatus(cfg, now) === 'active';
}

/** Multiplicador vigente neste instante: 2 ou 3 no evento, 1 fora dele. */
export function xpEventMultiplierAt(cfg, now = Date.now()) {
  const c = cfg && typeof cfg === 'object' && 'enabled' in cfg ? cfg : xpEventConfig(cfg);
  return isXpEventActive(c, now) ? c.multiplier : 1;
}

/** Próximo instante em que o estado muda sozinho (início ou fim), ou null
 *  se não há mudança futura. O banner agenda a reavaliação para esse
 *  instante +300 ms, como o timer de fronteira do app. */
export function xpEventNextChange(cfg, now = Date.now()) {
  const c = cfg && typeof cfg === 'object' && 'enabled' in cfg ? cfg : xpEventConfig(cfg);
  if (!c.enabled) return null;
  if (c.startsAt != null && now < c.startsAt) return c.startsAt;
  if (c.endsAt != null && now < c.endsAt) return c.endsAt;
  return null;
}

const XP_WEEKDAYS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const xpTwo = (n) => String(n).padStart(2, '0');

/** "até domingo à meia-noite", "até hoje às 15:30", etc. — cópia exata de
 *  _untilText em lib/widgets/xp_event_banner.dart. Hora LOCAL; fim à
 *  00:00 = dia anterior à meia-noite. endsAt null = "por tempo limitado". */
export function xpEventUntilText(cfg, now = Date.now()) {
  const c = cfg && typeof cfg === 'object' && 'enabled' in cfg ? cfg : xpEventConfig(cfg);
  const end = c.endsAt != null ? new Date(c.endsAt) : null;
  if (!end) return 'por tempo limitado';
  if (end.getHours() === 0 && end.getMinutes() === 0) {
    const lastDay = new Date(end.getTime() - 60_000);
    return `até ${XP_WEEKDAYS[lastDay.getDay()]} à meia-noite`;
  }
  const n = new Date(now);
  const today = new Date(n.getFullYear(), n.getMonth(), n.getDate());
  const endDay = new Date(end.getFullYear(), end.getMonth(), end.getDate());
  const diffDays = Math.round((endDay - today) / 86_400_000);
  const hour = `${xpTwo(end.getHours())}:${xpTwo(end.getMinutes())}`;
  if (diffDays === 0) return `até hoje às ${hour}`;
  if (diffDays === 1) return `até amanhã às ${hour}`;
  return `até ${XP_WEEKDAYS[end.getDay()]} às ${hour}`;
}

/** Título do banner por multiplicador (2x = DOBRO, 3x = TRIPLO). */
export function xpEventTitle(multiplier) {
  if (multiplier === 2) return 'XP EM DOBRO ATIVO!';
  if (multiplier === 3) return 'XP EM TRIPLO ATIVO!';
  return `XP ${multiplier}x ATIVO!`;
}

// ── Anúncios por espaço (painel do app → app_config/portal_ads) ─────────────
const AD_SLOTS = ['top', 'feed', 'side', 'article', 'footer'];

function slotFromDoc(s) {
  const okImg = /^https:\/\//i.test(s.imageUrl || ''), okLink = !s.linkUrl || /^https?:\/\//i.test(s.linkUrl);
  return s.enabled === true && okImg && okLink ? { name: s.name || 'Anunciante', image: s.imageUrl, link: s.linkUrl || '' } : null;
}
async function configuredSlots() {
  const w = await viaWorker({ tipo: 'anuncios' });
  if (w && w.slots && typeof w.slots === 'object') return w.slots;
  try {
    const d = await http(`${ROOT}/app_config/portal_ads?${KEY}`);
    const cfg = d ? fromFields(d.fields || {}) : {};
    const slots = {};
    for (const id of AD_SLOTS) if (cfg[id] && typeof cfg[id] === 'object') slots[id] = slotFromDoc(cfg[id]);
    return slots;
  } catch { return {}; }
}

/** { top, feed, side, article, footer } — cada um é um anúncio ou null (nada aparece).
 *  Espaço nunca salvo no painel = banner de parceria padrão (menos o rodapé). */
export async function fetchAdSlots() {
  return cached('adslots', async () => {
    const [legacy, configured] = await Promise.all([fetchAd(), configuredSlots()]);
    const out = {};
    for (const id of AD_SLOTS) out[id] = id in configured ? configured[id] : (id === 'footer' ? null : legacy);
    return out;
  });
}