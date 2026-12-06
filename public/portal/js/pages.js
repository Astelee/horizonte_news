// Páginas institucionais. Textos-base: revise antes de divulgar (principalmente Privacidade e Termos).
import { CONFIG } from './config.js';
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
  contato: {
    title: 'Contato',
    description: 'Fale com a redação do Horizonte News: WhatsApp, e-mail e Instagram.',
    html: `<p>Envie sugestões de pauta, correções ou mensagens para a redação:</p>
<ul>
<li>WhatsApp: <a href="${c.whatsapp}" target="_blank" rel="noopener">abrir conversa</a></li>
<li>E-mail: <a href="mailto:${c.email}">${c.email}</a></li>
<li>Instagram: <a href="${c.instagram}" target="_blank" rel="noopener">@horizontenews</a></li>
</ul>
<p>Para anunciar, veja a página de <a href="/anuncie" data-link>publicidade e parcerias</a>.</p>`,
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
  privacidade: {
    title: 'Política de Privacidade',
    description: 'Como o Horizonte News trata dados de visitantes do portal.',
    html: `<p>Esta política explica como o portal <strong>${CONFIG.siteName}</strong> (${CONFIG.siteUrl.replace('https://', '')}) trata informações dos visitantes, conforme a Lei Geral de Proteção de Dados (LGPD).</p>
<h2>Dados coletados</h2>
<p>A leitura do portal não exige cadastro. Como em qualquer site, o servidor pode registrar dados técnicos de acesso (endereço IP, navegador e páginas acessadas) para segurança e funcionamento.</p>
<h2>Cookies e ferramentas de terceiros</h2>
<p>Podemos usar ferramentas de análise de audiência (como o Google Analytics) e de publicidade para entender o uso do portal e exibir anúncios. Esses serviços podem usar cookies, de acordo com suas próprias políticas. Você pode bloquear cookies nas configurações do navegador.</p>
<h2>Links externos</h2>
<p>As matérias e anúncios podem levar a sites de terceiros, que têm políticas próprias.</p>
<h2>Seus direitos</h2>
<p>Você pode solicitar informações, correção ou exclusão de dados pelo e-mail <a href="mailto:${c.email}">${c.email}</a>.</p>
<h2>Aplicativo</h2>
<p>O tratamento de dados de contas no aplicativo Horizonte News segue a política publicada na Google Play.</p>`,
  },
  termos: {
    title: 'Termos de Uso',
    description: 'Regras de uso do portal Horizonte News.',
    html: `<p>Ao acessar o portal <strong>${CONFIG.siteName}</strong>, você concorda com os termos abaixo.</p>
<h2>Conteúdo</h2>
<p>Textos, imagens e vídeos publicados pertencem ao Horizonte News ou aos seus autores e parceiros. É permitido compartilhar links das matérias; a reprodução integral sem autorização não é permitida.</p>
<h2>Precisão das informações</h2>
<p>Buscamos informar com cuidado e corrigir erros assim que identificados. Correções podem ser solicitadas pela página de <a href="/contato" data-link>contato</a>.</p>
<h2>Publicidade</h2>
<p>Anúncios são identificados como publicidade. O Horizonte News não se responsabiliza por produtos e serviços de anunciantes.</p>
<h2>Alterações</h2>
<p>Estes termos podem ser atualizados a qualquer momento, com publicação nesta página.</p>`,
  },
};