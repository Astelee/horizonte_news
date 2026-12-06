// Acesso de leitura ao Firestore via REST (sem SDK, para o portal ficar leve).
import { CONFIG } from './config.js';

const { projectId, apiKey } = CONFIG.firebase;
const ROOT = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`;
const KEY = `key=${encodeURIComponent(apiKey)}`;
const PUBLISHED = 'publicado';

// Campos usados em listas (sem o texto completo, para pesar menos).
const LIST_FIELDS = ['titulo', 'resumo', 'categoria', 'capaUrl', 'capaAspectRatio', 'videoUrl',
  'publicadoEm', 'criadoEm', 'autorNome', 'status'];

export class ApiError extends Error {}

/** Quadro do vídeo como imagem (mesmo método do app): .../video/upload/so_1/.../arq.jpg */
export function videoThumb(url, second = 1) {
  if (!url || !/^https:\/\/res\.cloudinary\.com\//i.test(url) || !url.includes('/video/upload/')) return '';
  const noQuery = url.split('?')[0];
  const out = noQuery.replace('/video/upload/', `/video/upload/so_${second}/`);
  return out.replace(/\.[A-Za-z0-9]+$/, '') + '.jpg';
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
    coverRatio: typeof raw.capaAspectRatio === 'number' ? raw.capaAspectRatio : null,
    gallery: Array.isArray(raw.galeria) ? raw.galeria.filter(Boolean) : [],
    video: raw.videoUrl || '',
    author: raw.autorNome || '',
    publishedAt: raw.publicadoEm || raw.criadoEm || null,
    updatedAt: raw.atualizadoEm || null,
    words: Array.isArray(raw.palavrasBusca) ? raw.palavrasBusca : [],
    status: raw.status || '',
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

// ── API pública ─────────────────────────────────────────────────────────────

/** Notícias publicadas mais recentes. `before` (ISO) = cursor de paginação. */
export async function fetchFeed({ category = '', before = '', limit = CONFIG.pageSize } = {}) {
  const key = `feed:${category}:${before}:${limit}`;
  return cached(key, async () => {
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

/** Mais acessadas: usa os contadores `post_views` que o app já grava. */
export async function fetchMostRead(limit = 6) {
  return cached(`mostread:${limit}`, async () => {
    const views = await runQuery({ collection: 'post_views', filters: [], orderBy: 'totalViews', limit: limit + 4 });
    if (!views.length) return [];
    const names = views.map((v) => `projects/${projectId}/databases/(default)/documents/noticias/${v.id}`);
    const rows = await http(`${ROOT}:batchGet?${KEY}`, { documents: names, mask: { fieldPaths: LIST_FIELDS } });
    const byId = new Map((rows || []).filter((r) => r.found).map((r) => { const d = fromDoc(r.found); return [d.id, toPost(d)]; }));
    return views.map((v) => byId.get(v.id)).filter((p) => p && p.status === PUBLISHED).slice(0, limit);
  });
}

/** Configuração global do app: aqui só o banner de parceiro (adsBarMode = 'partner'). */
export async function fetchAd() {
  try {
    const cfg = await cached('config', async () => {
      const d = await http(`${ROOT}/app_config/global?${KEY}`);
      return d ? fromFields(d.fields || {}) : {};
    });
    if (cfg.adsBarMode !== 'partner') return null;
    const image = cfg.adsPartnerImageUrl, link = cfg.adsPartnerLinkUrl;
    if (!/^https:\/\//i.test(image || '') || !/^https?:\/\//i.test(link || '')) return null;
    return { name: cfg.adsPartnerName || 'Parceiro', image, link };
  } catch { return null; }
}