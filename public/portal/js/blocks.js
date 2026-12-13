// Matéria em blocos (campo `blocos`) e música — mesmas regras do app.
import { esc, picture, renderContent } from './render.js';

export function renderBlocks(p, inlineAd = '') {
  let ad = inlineAd;
  const music = p.music
    ? `<div data-music style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;border:1px solid #ff6b0066;border-radius:14px;padding:8px 12px;margin-bottom:16px">
      <button type="button" data-toggle aria-label="Tocar música" style="font-size:1.2rem;color:#ff6b00">▶</button>
      <span style="flex:1;min-width:120px;font-size:.85rem">${esc(p.music.nome || 'Trilha da matéria')}</span>
      <input type="range" data-volume min="0" max="1" step="0.05" value="0.7" aria-label="Volume" style="width:90px">
      <progress data-progress max="1" value="0" style="width:100%;height:4px;accent-color:#ff6b00"></progress>
      <audio src="${esc(p.music.url)}" preload="none" loop></audio></div>`
    : '';
  return music + p.blocks.map((b) => {
    if (b.tipo === 'texto') {
      const html = renderContent(b.texto, ad);
      ad = '';
      return `<div class="prose">${html}</div>`;
    }
    if (!/^https:\/\//i.test(b.url || '')) return '';
    if (b.tipo === 'foto') return `<figure class="cover">${picture(b.url, 'Imagem da matéria', { w: 1200, sizes: '(min-width:1024px) 760px, 100vw' })}</figure>`;
    if (b.tipo !== 'video') return '';
    const silent = b.audioOriginal === false;
    return `<video class="cover" controls preload="metadata" playsinline${silent ? ' muted data-silent' : ''} src="${esc(b.url)}"></video>`;
  }).join('');
}

/** Liga o áudio. Devolve a função de desmontagem. */
export function mountBlocks(root) {
  const audio = root.querySelector('[data-music] audio');
  const button = root.querySelector('[data-toggle]');
  const videos = [...root.querySelectorAll('article video')];
  const loud = new Set();
  let wanted = false, userPaused = false;

  const sync = () => {
    if (!audio) return;
    if (wanted && !loud.size) audio.play().catch(() => {});
    else audio.pause();
  };
  const stopAll = () => { wanted = false; videos.forEach((v) => v.pause()); audio?.pause(); };

  for (const v of videos) {
    const silent = v.hasAttribute('data-silent');
    if (silent) {
      v.muted = true;
      v.addEventListener('volumechange', () => { if (!v.muted) v.muted = true; });
    }
    v.addEventListener('play', () => {
      videos.forEach((o) => { if (o !== v) o.pause(); });
      if (!silent) loud.add(v);
      else if (!userPaused) wanted = true;
      sync();
    });
    const stopped = () => { loud.delete(v); sync(); };
    v.addEventListener('pause', stopped);
    v.addEventListener('ended', stopped);
  }

  if (audio) {
    button.addEventListener('click', () => {
      wanted = audio.paused;
      userPaused = !wanted;
      if (wanted) { videos.forEach((v) => v.pause()); loud.clear(); }
      sync();
    });
    const label = () => {
      button.textContent = audio.paused ? '▶' : '❚❚';
      button.setAttribute('aria-label', audio.paused ? 'Tocar música' : 'Pausar música');
    };
    audio.addEventListener('play', label);
    audio.addEventListener('pause', label);
    audio.volume = 0.7;
    root.querySelector('[data-volume]').addEventListener('input', (e) => { audio.volume = Number(e.target.value); });
    audio.addEventListener('timeupdate', () => {
      if (audio.duration) root.querySelector('[data-progress]').value = audio.currentTime / audio.duration;
    });
  }

  const onHide = () => { if (document.hidden) stopAll(); };
  document.addEventListener('visibilitychange', onHide);
  return () => { document.removeEventListener('visibilitychange', onHide); stopAll(); };
}