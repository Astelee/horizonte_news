// Utilidades pequenas e sem dependências (rodam no Workers e no Node 20+).

export class HttpError extends Error {
  constructor(status, code, message) {
    super(message || code);
    this.status = status;
    this.code = code;
  }
}

const encoder = new TextEncoder();

export function utf8(text) {
  return encoder.encode(text);
}

export function bytesToBase64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

export function base64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function bytesToBase64Url(bytes) {
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function base64UrlToBytes(b64url) {
  let b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4) b64 += '=';
  return base64ToBytes(b64);
}

export function base64UrlToJson(b64url) {
  return JSON.parse(new TextDecoder().decode(base64UrlToBytes(b64url)));
}

export function jsonToBase64Url(obj) {
  return bytesToBase64Url(utf8(JSON.stringify(obj)));
}

export async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', utf8(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** UUID (formato v4) sempre igual para a mesma entrada — usado como
 *  idempotency_key do OneSignal para nunca duplicar um push. */
export async function deterministicUuid(input) {
  const hex = (await sha256Hex(input)).slice(0, 32).split('');
  hex[12] = '4';
  hex[16] = '89ab'[parseInt(hex[16], 16) & 3];
  const h = hex.join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

/** Comparação de texto em tempo constante (segredos). */
export function timingSafeEqual(a, b) {
  const x = utf8(String(a));
  const y = utf8(String(b));
  let diff = x.length ^ y.length;
  const len = Math.max(x.length, y.length);
  for (let i = 0; i < len; i++) diff |= (x[i] || 0) ^ (y[i] || 0);
  return diff === 0;
}

export function truncate(text, max) {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max)}…` : clean;
}

export function requireString(value, name, { min = 1, max = 200 } = {}) {
  if (typeof value !== 'string' || value.length < min || value.length > max) {
    throw new HttpError(400, 'invalid_request', `Campo inválido: ${name}`);
  }
  return value;
}

/** Ids de documento do Firestore usados em caminhos: sem barras nem pontos soltos. */
export function requireDocId(value, name) {
  requireString(value, name, { min: 1, max: 1500 });
  if (/[\/\\]/.test(value) || value === '.' || value === '..' || value.startsWith('__')) {
    throw new HttpError(400, 'invalid_request', `Campo inválido: ${name}`);
  }
  return value;
}

export function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...SECURITY_HEADERS,
    },
  });
}

/** Limite de tempo de uma chamada de rede do Worker (padrão 10 s). Sem
 *  isso um fetch emperrado (JWKS, OAuth, Firestore) trava o handler para
 *  sempre — e no app, que aguarda o POST /v1/xp/comment, travaria o botão.
 *  O AbortController cancela o fetch de verdade; o Promise.race garante o
 *  erro mesmo quando o fetch ignora o sinal. Em timeout, HttpError 504. */
export const FETCH_TIMEOUT_MS = 10000;
export function fetchWithTimeout(fetchImpl, url, options, ms = FETCH_TIMEOUT_MS) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      reject(new HttpError(504, 'upstream_timeout', 'Tempo esgotado ao falar com o servidor.'));
    }, ms);
  });
  const ctrl = new AbortController();
  const abortTimer = setTimeout(() => { try { ctrl.abort(); } catch { /* ignora */ } }, ms);
  const attempt = (async () => {
    try {
      return await fetchImpl(url, { ...(options || {}), signal: ctrl.signal });
    } catch (e) {
      if (e?.name === 'AbortError' || ctrl.signal.aborted) {
        throw new HttpError(504, 'upstream_timeout', 'Tempo esgotado ao falar com o servidor.');
      }
      throw e;
    } finally {
      clearTimeout(abortTimer);
    }
  })();
  return Promise.race([attempt, timeout]).finally(() => clearTimeout(timer));
}

// ── Cabeçalhos de segurança (Etapa 8) ──────────────────────────────────────
// HSTS: o site é só HTTPS (Cloudflare); 1 ano, sem includeSubDomains/preload.
// CSP do portal: o portal não tem scripts inline nem handlers inline
// (só módulos de mesma origem + SDK do Firebase no gstatic + gtag opcional),
// mas USA atributos style="..." gerados pelo JS — por isso style-src precisa
// de 'unsafe-inline'. Imagens podem vir de qualquer https (foto do usuário,
// Cloudinary, Google); vídeos só do Cloudinary; embeds só do YouTube.
// A mesma string vive em firebase.json ("**") para as respostas do Hosting;
// o teste tests/portal/headers.test.mjs garante que as duas não divergem.
// A página de share (/noticia/{id}) tem script inline de redirecionamento e
// usa CSP_SHARE, que libera 'unsafe-inline' só em script-src.
export const HSTS = 'max-age=31536000';
export const SECURITY_HEADERS = { 'strict-transport-security': HSTS };
export const CSP_PORTAL = 'default-src \'self\'; script-src \'self\' https://www.gstatic.com https://apis.google.com https://www.googletagmanager.com https://cdn.onesignal.com; style-src \'self\' \'unsafe-inline\' https://fonts.googleapis.com; img-src \'self\' data: https:; media-src \'self\' https://res.cloudinary.com; connect-src \'self\' https://firestore.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://www.google-analytics.com https://*.firebaseapp.com https://api.onesignal.com; font-src \'self\' https://fonts.googleapis.com https://fonts.gstatic.com; frame-src \'self\' https://*.firebaseapp.com https://content.googleapis.com https://www.youtube.com https://www.youtube-nocookie.com; object-src \'none\'; base-uri \'self\'; form-action \'self\'; frame-ancestors \'self\'; upgrade-insecure-requests';
export const CSP_SHARE = 'default-src \'self\'; script-src \'self\' \'unsafe-inline\'; style-src \'self\' \'unsafe-inline\'; img-src \'self\' data: https:; media-src \'self\' https://res.cloudinary.com; connect-src \'self\' https://firestore.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://www.google-analytics.com https://*.firebaseapp.com; font-src \'self\'; frame-src https://www.youtube.com https://www.youtube-nocookie.com; object-src \'none\'; base-uri \'self\'; form-action \'self\'; frame-ancestors \'self\'; upgrade-insecure-requests';