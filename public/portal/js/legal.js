// Renderização das páginas /termos e /privacidade a partir de legal-content.js (fonte única).
// O app Android abre estas mesmas URLs no navegador interno; não há segunda cópia do texto.
import { LEGAL_DOCS } from './legal-content.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ICON = {
  doc: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/></svg>',
  shield: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 5 6v5c0 4.5 3 8.2 7 10 4-1.8 7-5.5 7-10V6z"/><path d="m9 12 2 2 4-4"/></svg>',
  up: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 14 6-6 6 6"/></svg>',
};
const pad = (n) => String(n).padStart(2, '0');

/** HTML completo da página de um documento legal ('termos' | 'privacidade'). */
export function legalPageHtml(key) {
  const d = LEGAL_DOCS[key];
  if (!d) return '';
  const other = LEGAL_DOCS[key === 'termos' ? 'privacidade' : 'termos'];
  const toc = d.sections.map((s, i) => `<li><a href="#${s.id}" data-anchor="${s.id}"><span class="lg-toc__n">${pad(i + 1)}</span><span>${esc(s.title)}</span></a></li>`).join('');
  const hl = d.highlights.map((h) => `<a class="lg-hl" href="#${h.id}" data-anchor="${h.id}"><span class="lg-hl__k">${esc(h.label)}</span><strong>${esc(h.text)}</strong></a>`).join('');
  const body = d.sections.map((s, i) => `<section class="lg-sec" id="${s.id}" aria-labelledby="${s.id}-t">
<h2 id="${s.id}-t"><span class="lg-sec__n" aria-hidden="true">${pad(i + 1)}</span><span>${esc(s.title)}</span></h2>
<div class="lg-sec__b">${s.html}</div></section>`).join('');
  return `<div class="wrap lg-wrap"><div class="lg" data-legal="${d.slug}">
<nav class="crumbs" aria-label="Você está em"><a href="/" data-link>Início</a><span>${esc(d.title)}</span></nav>
<header class="lg-hero">
<span class="lg-hero__grid" aria-hidden="true"></span><span class="lg-hero__glow" aria-hidden="true"></span>
<div class="lg-hero__in">
<span class="lg-hero__tag">${key === 'termos' ? ICON.doc : ICON.shield}${esc(d.kicker)}</span>
<h1 class="lg-hero__title">${esc(d.title)}</h1>
<p class="lg-hero__intro">${esc(d.intro)}</p>
<p class="lg-hero__meta"><span class="lg-chip">Última atualização: <time datetime="${d.updatedISO}">${esc(d.updated)}</time></span><span class="lg-chip">${d.sections.length} seções</span></p>
</div></header>
<div class="lg-hls" role="list" aria-label="Pontos importantes">${hl}</div>
<div class="lg-cols">
<aside class="lg-side"><details class="lg-toc" open><summary>Índice</summary><nav aria-label="Índice de ${esc(d.title)}"><ol>${toc}</ol></nav></details></aside>
<article class="lg-main">${body}
<footer class="lg-end">
<p>Horizonte News — ${esc(d.title)} — Última atualização: ${esc(d.updated)}</p>
<p class="lg-end__nav"><a class="btn" href="/" data-link>Voltar ao início</a><a class="lg-end__alt" href="/${other.slug}" data-link>Ver também: ${esc(other.title)}</a></p>
</footer></article>
</div>
<a class="lg-top" href="#" data-anchor="" aria-label="Voltar ao topo">${ICON.up}</a>
</div></div>`;
}

/** Ativa índice/âncoras sem mexer no histórico do roteador (replaceState não dispara popstate),
 *  destaca a seção visível e rola até o #hash da URL. Retorna a função de limpeza. */
export function initLegalPage(root = document) {
  const lg = root.querySelector('.lg');
  if (!lg) return () => {};
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const goto = (id, push) => {
    const el = id ? document.getElementById(id) : null;
    if (id && !el) return;
    (el || document.body).scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    if (push) history.replaceState(null, '', location.pathname + location.search + (id ? '#' + id : ''));
    if (el) { el.setAttribute('tabindex', '-1'); el.focus({ preventScroll: true }); }
  };
  const onClick = (e) => {
    const a = e.target.closest('a[data-anchor]');
    if (!a || !lg.contains(a)) return;
    e.preventDefault();
    goto(a.dataset.anchor, true);
  };
  lg.addEventListener('click', onClick);

  let io = null;
  const links = [...lg.querySelectorAll('.lg-toc a')];
  if ('IntersectionObserver' in window) {
    io = new IntersectionObserver((ents) => {
      for (const en of ents) {
        if (!en.isIntersecting) continue;
        links.forEach((l) => l.toggleAttribute('aria-current', l.dataset.anchor === en.target.id));
      }
    }, { rootMargin: '-120px 0px -65% 0px' });
    lg.querySelectorAll('.lg-sec').forEach((s) => io.observe(s));
  }
  const top = lg.querySelector('.lg-top');
  const onScroll = () => top && top.classList.toggle('is-on', scrollY > 700);
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  const h = decodeURIComponent(location.hash.replace(/^#/, ''));
  // Link direto (/termos#secao): rola depois que o layout assenta (fontes e rodapé podem deslocá-lo).
  const timers = [];
  if (h) {
    const jump = () => { const el = document.getElementById(h); if (el) el.scrollIntoView({ block: 'start' }); };
    timers.push(setTimeout(() => goto(h, false), 60), setTimeout(jump, 900));
  }
  return () => { timers.forEach(clearTimeout);  lg.removeEventListener('click', onClick); removeEventListener('scroll', onScroll); if (io) io.disconnect(); };
}