// Cron de agendamento de publicação (Etapa 7).
//
// Como agendar (até o editor do app ganhar os campos, num futuro build):
// no Firebase Console, criar/editar o doc em `noticias` com
// status = "rascunho" e scheduledAt = Timestamp da data/hora desejada.
// O cron (a cada 5 min, ver [triggers] no wrangler.toml) publica os
// rascunhos vencidos e dispara o push — sem tocar no app Flutter.
//
// Idempotência em duas travas:
//   1. a virada de status acontece dentro de uma transação que re-lê o doc
//      e só grava se ele AINDA for rascunho e AINDA estiver vencido — uma
//      segunda passada encontra status "publicado" e não republica nem
//      re-envia o push;
//   2. a chave do OneSignal news|{postId}|{publishedMs} (ver sendNewsPush
//      em notify.js) é a mesma da publicação manual pelo app.
//
// A consulta usa só igualdade (status == "rascunho") e o vencimento é
// filtrado em código — não precisa de índice composto no Firestore
// (rascunhos são poucos; no máximo 50 por passada).

const DRAFT = 'rascunho';
const PUBLISHED = 'publicado';
const MAX_DRAFTS_PER_RUN = 50;

/** scheduledAt pode vir como Timestamp (Date), número (ms desde a época) ou string ISO. Inválido = null (nunca vence). */
export function scheduledMs(value) {
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isNaN(ms) ? null : ms;
  }
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const ms = Date.parse(value.trim());
    return Number.isNaN(ms) ? null : ms;
  }
  return null;
}

export function createScheduledHandler({ fs, sendNewsPush, now = () => Date.now() }) {
  return async function runScheduled() {
    const nowMs = now();
    const drafts = await fs.query('noticias', [['status', DRAFT]], MAX_DRAFTS_PER_RUN);
    const due = drafts.filter((d) => {
      const ms = scheduledMs(d.scheduledAt);
      return ms !== null && ms <= nowMs;
    });

    const published = [];
    const pushed = [];
    const failed = [];
    for (const draft of due) {
      const path = `noticias/${draft.id}`;
      let flipped = null;
      let committed = false;
      try {
        ({ committed } = await fs.runTransaction([path], (docs) => {
          const post = docs[path];
          if (!post) return [];
          // Re-lê dentro da transação: só vira se AINDA for rascunho e
          // AINDA estiver vencido — edição manual ou outra passada no meio
          // do caminho não republica nem duplica o push.
          if (post.status !== DRAFT) return [];
          const ms = scheduledMs(post.scheduledAt);
          if (ms === null || ms > nowMs) return [];
          flipped = { ...post, status: PUBLISHED, publicadoEm: new Date(nowMs) };
          delete flipped.scheduledAt;
          return [{
            type: 'update',
            path,
            data: { status: PUBLISHED, publicadoEm: new Date(nowMs) },
            deleteFields: ['scheduledAt'],
            mustExist: true,
          }];
        }));
      } catch (e) {
        // A transação falhou (ex.: Firestore fora): o doc continua rascunho
        // e a próxima passada tenta de novo — não trava os demais.
        console.error('Agendamento: transação falhou', draft.id, e);
        continue;
      }
      if (!committed || !flipped) continue;
      published.push(draft.id);
      try {
        const result = await sendNewsPush(flipped);
        if (result.ok) pushed.push(draft.id);
        else {
          // OneSignal respondeu sem enviar (ex.: ninguém inscrito). A
          // notícia já está publicada; o push pode ser reenviado à mão
          // (POST /v1/notify/news) — não desfaz a publicação.
          console.error('Agendamento: push não enviado', draft.id, result.message);
          failed.push(draft.id);
        }
      } catch (e) {
        console.error('Agendamento: push falhou', draft.id, e);
        failed.push(draft.id);
      }
    }
    return { ok: true, checked: drafts.length, due: due.length, published, pushed, failed };
  };
}
