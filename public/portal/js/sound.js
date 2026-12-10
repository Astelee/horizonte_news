// Músicas ambiente em loop do portal — espelham profile_screen.dart
// (ambient.mp3, volume 0.4, loop) e ranking_screen.dart (ranking.mp3).
// O app NÃO tem botão de mudo nem gate de data-saver — os dois são
// comportamento NOVO do portal (o briefing pede).
//
// Regras:
//  - ambient no /perfil, ranking no /ranking; para ao sair da tela
//    (cleanup do roteador) e quando a aba fica oculta (visibilitychange).
//  - Com Economia de dados ligada, o MP3 NEM É BAIXADO (o Audio só é
//    criado depois do gate — dataSaverEnabled, settings.js).
//  - Mudo persistido (localStorage hn:sound_enabled, padrão ligado) +
//    linha em /configuracoes.
//  - play() rejeitado (autoplay bloqueado sem gesto) nunca deixa erro não
//    tratado: tenta de novo no primeiro pointerdown/click.
//  - Volume 0.4, loop. (mixWithOthers não existe na web — o <audio> do
//    navegador já mistura com outros apps.)
//  - Os MP3s vivem em assets/sounds/ e são copiados para
//    public/portal/sounds/ PELO deploy (deploy_hosting.yml) — nunca
//    commitados em public/ (11 MB duplicados).
// ES module: Audio e document injetáveis (testes usam FakeAudio).
// A chave de Economia de dados é a mesma de settings.js (DATA_SAVER_KEY):
// o gate precisa lê-la sem importar settings.js — que importa este módulo
// para o interruptor de som (import circular).
export const DATA_SAVER_KEY = 'hn:data_saver';
export const isDataSaverOn = (storage) => {
  try { return storage?.getItem?.(DATA_SAVER_KEY) === '1'; } catch { return false; }
};

export const SOUND_ENABLED_KEY = 'hn:sound_enabled';
export const SOUND_VOLUME = 0.4;
export const SOUND_TRACKS = {
  ambient: '/portal/sounds/ambient.mp3',
  ranking: '/portal/sounds/ranking.mp3',
};

/** Mudo persistido: padrão ligado (ausente = true). */
export function soundEnabled(storage) {
  try {
    const v = storage?.getItem?.(SOUND_ENABLED_KEY);
    return v == null ? true : v === '1';
  } catch { return true; }
}
export function setSoundEnabled(storage, on) {
  const v = on === true;
  try { storage?.setItem?.(SOUND_ENABLED_KEY, v ? '1' : '0'); } catch { /* modo privado */ }
  return v;
}

/** Player de uma faixa em loop. `env` injeta AudioCtor/doc/storage/dataSaver
 *  (testes). O gate de data-saver e o mudo são checados ANTES de criar o
 *  Audio — sem eles, o MP3 nem é baixado. */
export function createSoundPlayer(env = {}) {
  const AudioCtor = env.AudioCtor || (typeof Audio !== 'undefined' ? Audio : null);
  const doc = env.doc || (typeof document !== 'undefined' ? document : null);
  const storage = env.storage || (typeof localStorage !== 'undefined' ? localStorage : null);
  const isDataSaver = env.dataSaver || (() => isDataSaverOn(storage));
  let audio = null, track = null, started = false, waitingGesture = false;

  const tryPlay = () => {
    if (!audio) return;
    let p;
    try { p = audio.play(); } catch { p = Promise.reject(new Error('play-threw')); }
    if (p && typeof p.catch === 'function') {
      p.catch(() => {
        // Autoplay bloqueado sem gesto: tenta de novo no primeiro toque.
        if (waitingGesture) return;
        waitingGesture = true;
        const retry = () => {
          waitingGesture = false;
          if (started) tryPlay();
        };
        doc?.addEventListener?.('pointerdown', retry, { once: true });
        doc?.addEventListener?.('click', retry, { once: true });
      });
    }
  };

  const onVisibility = () => {
    if (!audio) return;
    if (doc?.hidden) { try { audio.pause(); } catch { /* ignora */ } }
    else if (started) tryPlay();
  };
  if (doc?.addEventListener) doc.addEventListener('visibilitychange', onVisibility);

  return {
    get track() { return track; },
    isPlaying() { return !!audio && audio.paused === false; },
    play(name) {
      const url = SOUND_TRACKS[name];
      if (!url) return false;
      if (isDataSaver() || !soundEnabled(storage)) return false;
      if (!AudioCtor) return false;
      if (track === name && audio) { started = true; tryPlay(); return true; }
      this.stop();
      audio = new AudioCtor(url);
      audio.loop = true;
      audio.volume = SOUND_VOLUME;
      audio.preload = 'auto';
      track = name;
      started = true;
      tryPlay();
      return true;
    },
    stop() {
      started = false;
      if (audio) { try { audio.pause(); } catch { /* ignora */ } audio = null; }
      track = null;
    },
    destroy() {
      this.stop();
      if (doc?.removeEventListener) doc.removeEventListener('visibilitychange', onVisibility);
    },
  };
}

// ── Faixa compartilhada (uma por vez no portal inteiro) ────────────────────
// viewProfile e viewRanking usam esta API: tocar a segunda faixa para a
// primeira (ex.: o refresh do ranking re-monta a tela sem passar pelo
// cleanup do roteador), e o stop devolvido é idempotente.
let shared = null;
export function stopSoundTrack() {
  if (shared) { try { shared.destroy(); } catch { /* ignora */ } shared = null; }
}
/** Toca a faixa (ou nada, se o gate/mudo bloquear). Devolve o stop. */
export function playSoundTrack(name, env = {}) {
  stopSoundTrack();
  const player = createSoundPlayer(env);
  if (!player.play(name)) return () => {};
  shared = player;
  return () => { if (shared === player) { try { player.destroy(); } catch { /* ignora */ } shared = null; } };
}
