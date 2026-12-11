// Alternância avatar Premium ↔ foto de perfil — espelho de
// lib/widgets/app_avatar.dart (UserAvatarDisplay → _PremiumAvatarPhotoCycle).
//
// No app, quando o usuário tem um avatar animado Premium equipado E uma
// foto de perfil, os dois se alternam em loop contínuo DENTRO do círculo
// do avatar (o "emblema" do pedido do Diego é esse avatar Premium
// equipado — o emblema de check-in é outra coisa: um selo pequeno no
// canto inferior direito, que NÃO alterna). Ciclo do app:
// avatar visível por 6 s → fade de 600 ms → foto visível por 3 s → fade
// de 600 ms de volta ao avatar, e repete. A foto fica sempre por baixo;
// só a camada do avatar some/reaparece (AnimatedOpacity, easeInOut).
// Sem foto, só o avatar; sem avatar Premium, foto ou iniciais — nada
// alterna. Vale em todo lugar que usa UserAvatarDisplay (perfil, ranking,
// comentários, configurações, drawer...); no portal, o ponto único é
// avatarHtml (auth-ui.js), então o ciclo vale nos mesmos lugares.
//
// ES module: as funções puras e o ciclo (com `env` injetável) são
// testáveis em Node; só start/stop tocam o DOM.
export const AVATAR_CYCLE_AVATAR_MS = 6000;
export const AVATAR_CYCLE_PHOTO_MS = 3000;
export const AVATAR_CYCLE_FADE_MS = 600;

/** Só alterna quando há os dois lados: avatar Premium equipado E foto
 *  (mesma condição do app: avatarId != null && hasPhoto). */
export function shouldCycleAvatar({ premiumAvatarId = null, photoUrl = null } = {}) {
  return !!premiumAvatarId && /^https:\/\//i.test(String(photoUrl || ''));
}

/** Tempo até a próxima troca, dado o lado visível agora (app: Timer de
 *  6 s no avatar, 3 s na foto). */
export function cycleDelayFor(showAvatar) {
  return showAvatar ? AVATAR_CYCLE_AVATAR_MS : AVATAR_CYCLE_PHOTO_MS;
}

/** Próximo lado visível (o ciclo só inverte o lado atual). */
export function nextCycleShowAvatar(showAvatar) {
  return !showAvatar;
}

function defaultEnv() {
  return {
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (id) => clearTimeout(id),
    now: () => Date.now(),
    matchMedia: (q) => {
      try {
        if (typeof matchMedia === 'function') return matchMedia(q);
        if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') return window.matchMedia(q);
      } catch { /* sem matchMedia: anima */ }
      return { matches: false };
    },
  };
}

/** Movimento reduzido pedido pelo sistema: sem alternância automática —
 *  o avatar Premium fica visível (estado inicial do app). */
export function prefersReducedMotion(env = defaultEnv()) {
  try {
    return !!env.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  } catch {
    return false;
  }
}

// A alternância não baixa nada novo: a foto já está no DOM (o <img> do
// avatarHtml) e o avatar Premium é canvas — por isso NÃO há gate de
// economia de dados aqui (o data-saver do portal só reduz a largura da
// foto, em render.js). O CSS também desliga a transição com
// prefers-reduced-motion, para o caso de a classe mudar por outro caminho.
let cycleCleanups = [];
// Relógio do ciclo: marca o início da alternância na página. As telas
// refazem o HTML do avatar a cada atualização ao vivo (snapshot do perfil,
// posição no ranking, selo de aprovação...) e re-ligam o ciclo; sem um
// relógio comum, cada re-ligação voltava ao avatar e zerava os 6 s — a foto
// quase nunca aparecia. Com o relógio, o lado visível continua o mesmo
// depois do novo desenho. Sem `env.now` (testes antigos), recomeça no avatar.
let cycleClockStart = null;

/** Posição (ms) dentro do ciclo avatar+foto agora; 0 sem relógio. */
function cyclePhaseMs(env) {
  if (typeof env.now !== 'function') return 0;
  const now = env.now();
  if (cycleClockStart == null) cycleClockStart = now;
  const period = AVATAR_CYCLE_AVATAR_MS + AVATAR_CYCLE_PHOTO_MS;
  return Math.max(0, now - cycleClockStart) % period;
}

/** Para todos os ciclos ligados (chamar antes de re-montar a tela). */
export function stopAvatarPhotoCycles(env = defaultEnv()) {
  for (const stop of cycleCleanups) {
    try { stop(); } catch { /* timer já vencido */ }
  }
  cycleCleanups = [];
}

/** Liga o ciclo em cada [data-avatar-cycle] do escopo (padrão: o
 *  documento). Re-ligar após cada render para e rearma os timers —
 *  mesmo padrão de startPremiumAvatarAnim. Sem elementos, não faz nada. */
export function startAvatarPhotoCycles(root, env = defaultEnv()) {
  stopAvatarPhotoCycles(env);
  const scope = root || (typeof document !== 'undefined' ? document : null);
  if (!scope || typeof scope.querySelectorAll !== 'function') return;
  if (prefersReducedMotion(env)) return;
  const els = scope.querySelectorAll('[data-avatar-cycle]');
  const phase = cyclePhaseMs(env);
  for (const el of els) {
    // Sem relógio ou no início: começa no avatar, como o app (_showAvatar = true).
    let showAvatar = phase < AVATAR_CYCLE_AVATAR_MS;
    let timer = 0;
    if (!showAvatar) el.classList.add('av__cycle--photo');
    const schedule = (first = false) => {
      const delay = first
        ? (showAvatar ? AVATAR_CYCLE_AVATAR_MS - phase : AVATAR_CYCLE_AVATAR_MS + AVATAR_CYCLE_PHOTO_MS - phase)
        : cycleDelayFor(showAvatar);
      timer = env.setTimeout(() => {
        showAvatar = nextCycleShowAvatar(showAvatar);
        if (showAvatar) el.classList.remove('av__cycle--photo');
        else el.classList.add('av__cycle--photo');
        schedule();
      }, delay);
    };
    schedule(true);
    cycleCleanups.push(() => env.clearTimeout(timer));
  }
}