// Páginas institucionais. Textos-base: revise antes de divulgar. (Termos e Privacidade vêm de legal-content.js.)
import { CONFIG } from './config.js';
import { LEGAL_DOCS } from './legal-content.js';
const c = CONFIG.contact;

export const PAGES = {
  sobre: {
    title: 'Sobre o Horizonte News',
    description: 'Conheça o Horizonte News, portal de notícias de Horizonte, Pacajus, Itaitinga, Chorozinho e Ceará.',
    html: `<p>O <strong>Horizonte News</strong> é um portal de notícias com foco na região de Horizonte, Pacajus, Itaitinga e Chorozinho, no Ceará, com cobertura também de Ceará, Brasil, Mundo, Esportes, Saúde e Entretenimento.</p>
<p>As mesmas notícias estão disponíveis no aplicativo Horizonte News para Android, com notificações de últimas notícias.</p>
<h2>Fale com a redação</h2>
<p>Sugestões de pauta, correções e denúncias podem ser enviadas pela página de <a href="/contato" data-link>contato</a>.</p>`,
  },
  // Fale Conosco: mesmo conteúdo e visual da tela do app (lib/screens/contact_screen.dart).
  contato: {
    title: 'Fale Conosco',
    layout: 'contact',
    description: 'Fale com a redação do Horizonte News: site oficial, Instagram e e-mail comercial. Para anunciar, chame no WhatsApp.',
    html: `<section class="ct" aria-label="Fale Conosco">
<header class="ct-hero">
<span class="ct-hero__grid" aria-hidden="true"></span><span class="ct-hero__glow" aria-hidden="true"></span>
<div class="ct-hero__in"><span class="ct-hero__tag">HORIZONTE NEWS</span><h1 class="ct-hero__title">Fale<br>Conosco</h1></div>
</header>
<div class="ct-body">
<div class="ct-call"><span class="ct-call__bar" aria-hidden="true"></span><div><p class="ct-call__t">Você faz parte do jornalismo</p>
<p class="ct-call__d">Fale diretamente com nossa redação pelo site ou anuncie sua marca conosco via WhatsApp.</p></div></div>
<h2 class="ct-sec"><span aria-hidden="true"></span>CANAIS OFICIAIS</h2>
<a class="ct-official ct-in" style="--d:100ms" href="${c.siteOficial}" target="_blank" rel="noopener">
<span class="ct-official__ic"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3c3 3.5 3 14 0 18-3-4-3-14.5 0-18z"/></svg></span>
<span class="ct-official__tx"><span class="ct-official__tag">SITE OFICIAL</span><strong>Fale Conosco Oficial</strong><small>E-mail e telefone de contato oficial da redação</small></span>
<span class="ct-official__go" aria-hidden="true"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></span></a>
<a class="ct-card ct-in" style="--d:200ms;--cc:225,48,108" href="${c.instagram}" target="_blank" rel="noopener">
<span class="ct-card__ic"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l1.5-2h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg></span>
<span class="ct-card__tx"><span class="ct-card__row"><strong>Instagram Oficial</strong><span class="ct-card__tag">@HORIZONTENEWS</span></span><small>Acompanhe as notícias em tempo real e mande DM</small></span>
<span class="ct-card__go" aria-hidden="true"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></span></a>
<a class="ct-card ct-in" style="--d:300ms;--cc:37,211,102" href="mailto:${c.email}">
<span class="ct-card__ic"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg></span>
<span class="ct-card__tx"><span class="ct-card__row"><strong>E-mail Comercial</strong><span class="ct-card__tag">COMERCIAL</span></span><small>Parcerias, publicidade e contato institucional</small></span>
<span class="ct-card__go" aria-hidden="true"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></span></a>
<a class="ct-promo ct-in" style="--d:400ms" href="${c.whatsappAds}" target="_blank" rel="noopener">
<span class="ct-promo__tx"><span class="ct-promo__tag">ANUNCIE CONOSCO</span><strong>Leve sua marca<br>até Horizonte</strong>
<small>Alcance milhares de leitores locais<br>todos os dias.</small>
<span class="ct-promo__btn">Chamar no WhatsApp <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 11.5a8.5 8.5 0 0 1-12.4 7.5L3 21l2-5.6A8.5 8.5 0 1 1 21 11.5z"/></svg></span></span>
<span class="ct-promo__ic" aria-hidden="true"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10v4a1 1 0 0 0 1 1h3l8 4V5L7 9H4a1 1 0 0 0-1 1z"/><path d="M18.5 9a4 4 0 0 1 0 6"/></svg></span></a>
</div></section>`,
  },
  anuncie: {
    title: 'Publicidade e parcerias',
    description: 'Anuncie no Horizonte News e alcance leitores de Horizonte, Pacajus, Itaitinga, Chorozinho e Ceará.',
    html: `<p>Divulgue sua marca para leitores da região no portal e no aplicativo Horizonte News.</p>
<ul><li>Banner no topo e entre as notícias</li><li>Banner na barra lateral</li><li>Banner dentro das matérias</li></ul>
<p>Fale com a nossa equipe comercial e receba uma proposta:</p>
<p><a class="btn" href="${c.whatsappAds}" target="_blank" rel="noopener">Falar no WhatsApp</a></p>
<p>Ou por e-mail: <a href="mailto:${c.email}">${c.email}</a></p>`,
  },
  // Termos de Uso e Política de Privacidade: texto único em legal-content.js (site e app),
  // renderizado por legal.js (layout 'legal').
  privacidade: { title: LEGAL_DOCS.privacidade.title, layout: 'legal', description: LEGAL_DOCS.privacidade.description },
  termos: { title: LEGAL_DOCS.termos.title, layout: 'legal', description: LEGAL_DOCS.termos.description },
};