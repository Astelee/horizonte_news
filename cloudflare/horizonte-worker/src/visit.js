// Contagem de visitantes do site (anônima, sem login).
//
//   POST /v1/visit { visitorId }
//
// Grava em dois documentos:
//   site_stats/visitors  — uniqueVisitors, totalVisits, lastVisitAt,
//                          createdAt (só na criação: é a data em que a
//                          contagem começou, mostrada no painel ADM)
//   site_visitors/{visitorId} — firstSeenAt, lastSeenAt do id anônimo
//
// Dedupe: 1 visita por visitante a cada 24 h (mesmo intervalo das views
// por matéria). O visitante é o MESMO id aleatório que o portal já gera
// para as views (hn:visitor em localStorage) — nunca e-mail, uid, IP ou
// User-Agent. Robôs não contam: o anti-robô (isBot) e a validação do id
// são os MESMOS de views.js, sem duplicar lógica.
//
// O painel ADM do app lê site_stats/visitors (regras: só isAdmin lê);
// site_visitors não tem acesso por cliente (nem admin pelo app).
// O Worker grava pelo service account e ignora as regras.

import { HttpError } from './util.js';
import { isBot, VISITOR_ID_RE, toMs } from './views.js';

/** 1 visita por visitante a cada 24 h. */
export const VISIT_COOLDOWN_MS = 24 * 3600 * 1000;

export function createVisitHandlers({ fs, now = () => Date.now() }) {
  return {
    /** Body: { visitorId }. `userAgent` vem do cabeçalho da requisição. */
    async record(body, userAgent) {
      if (isBot(userAgent)) {
        return { ok: true, counted: false, reason: 'bot', uniqueVisitors: null, totalVisits: null };
      }
      const visitorId = typeof body?.visitorId === 'string' && VISITOR_ID_RE.test(body.visitorId)
        ? body.visitorId
        : null;
      if (!visitorId) throw new HttpError(400, 'invalid_request', 'Campo inválido: visitorId');

      const statsPath = 'site_stats/visitors';
      const visitorPath = `site_visitors/${visitorId}`;
      const nowMs = now();
      let counted = false;
      let uniqueVisitors = null;
      let totalVisits = null;
      try {
        const result = await fs.runTransaction([statsPath, visitorPath], (docs) => {
          const stats = docs[statsPath];
          const visitor = docs[visitorPath];
          uniqueVisitors = Number(stats?.uniqueVisitors) || 0;
          totalVisits = Number(stats?.totalVisits) || 0;
          // Dentro do intervalo: não conta de novo (nem mexe no lastVisitAt).
          if (visitor && nowMs - toMs(visitor.lastSeenAt) < VISIT_COOLDOWN_MS) return null;
          counted = true;
          totalVisits += 1;
          const isNew = !visitor;
          uniqueVisitors += isNew ? 1 : 0;
          const statsData = {
            uniqueVisitors, totalVisits, lastVisitAt: new Date(nowMs),
            // createdAt só na criação: é a data em que a contagem começou.
            // Em update ele NUNCA entra (senão sobrescreveria a origem).
            ...(stats ? {} : { createdAt: new Date(nowMs) }),
          };
          const writes = [
            stats
              ? { type: 'update', path: statsPath, data: statsData, mustExist: true }
              : { type: 'create', path: statsPath, data: statsData },
          ];
          writes.push(visitor
            ? { type: 'update', path: visitorPath, data: { lastSeenAt: new Date(nowMs) } }
            : {
              type: 'create',
              path: visitorPath,
              data: { firstSeenAt: new Date(nowMs), lastSeenAt: new Date(nowMs) },
            });
          return writes;
        });
        if (!result.committed) {
          return { ok: true, counted: false, reason: 'cooldown', uniqueVisitors, totalVisits };
        }
        return { ok: true, counted: true, reason: null, uniqueVisitors, totalVisits };
      } catch (e) {
        // Corrida: outro pedido criou o visitante primeiro (create com exists:false).
        if (e instanceof HttpError && e.status === 409) {
          const cur = await fs.get(statsPath).catch(() => null);
          return {
            ok: true, counted: false, reason: 'already_counted',
            uniqueVisitors: Number(cur?.uniqueVisitors) || 0,
            totalVisits: Number(cur?.totalVisits) || 0,
          };
        }
        throw e;
      }
    },
  };
}
