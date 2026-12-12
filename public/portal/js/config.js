// Configuração central do portal Horizonte News.
// Para mudar categorias, contatos ou ligar o Google Analytics, edite só este arquivo.

export const CONFIG = {
  siteName: 'Horizonte News',
  siteUrl: 'https://horizontenews.app.br',
  tagline: 'Notícias de Horizonte, Pacajus, Itaitinga, Chorozinho e Ceará',
  logo: '/noticia/icon.png',
  playStoreUrl: 'https://play.google.com/store/apps/details?id=com.astelee.horizonte_news',

  // Chave pública do app Android (a mesma do google-services.json). Não é segredo:
  // quem protege os dados são as regras do Firestore (leitura pública só de `noticias`,
  // `post_views` e `app_config`).
  firebase: {
    projectId: 'horizontenews-6b48f',
    apiKey: 'AIzaSyAAzDgrlLGUTsu3helestO6USQ5UMC8N3A',
    // Domínio usado no login com Google (2026-12-11: o padrão do Firebase
    // QUEBRA o signInWithRedirect em navegadores modernos — o SDK lê o
    // resultado num iframe de origem cruzada (__/auth/iframe) e o
    // armazenamento dele é particionado quando o app está num domínio
    // personalizado; o handler devolve "missing initial state" e o
    // getRedirectResult falha com auth/internal-error. Guia oficial:
    // firebase.google.com/docs/auth/web/redirect-best-practices, Opção 1.
    // O domínio personalizado JÁ serve o handler do Firebase
    // (https://horizontenews.app.br/__/auth/handler), então usar o próprio
    // domínio como authDomain deixa app e helper na mesma origem. Exige
    // autorizar o URI de redirecionamento
    // https://horizontenews.app.br/__/auth/handler no cliente OAuth do
    // Google Cloud (o URI do firebaseapp.com continua autorizado).
    authDomain: 'horizontenews.app.br',
    sdkVersion: '10.14.1',
  },

  contact: {
    whatsapp: 'https://wa.me/5585994130806',
    whatsappAds: 'https://wa.me/5585994130806?text=Ol%C3%A1!%20Gostaria%20de%20anunciar%20no%20Horizonte%20News.',
    instagram: 'https://instagram.com/horizontenews',
    email: 'diego.magno321@gmail.com',
    // Mesmo link do card "Fale Conosco Oficial" do app (contact_screen.dart).
    siteOficial: 'https://astelee.github.io/horizonte_site/#contato',
  },

  // Google Analytics 4 (ex.: 'G-XXXXXXXXXX'). Vazio = nada é carregado.
  analyticsId: '',
  // Token de verificação do Google Search Console (conteúdo da meta tag). Vazio = não insere.
  searchConsoleToken: '',

  // Os nomes (`name`) precisam ser IGUAIS aos usados no editor do app (campo `categoria`).
  categories: [
    { name: 'Horizonte', slug: 'horizonte' },
    { name: 'Pacajus', slug: 'pacajus' },
    { name: 'Itaitinga', slug: 'itaitinga' },
    { name: 'Chorozinho', slug: 'chorozinho' },
    { name: 'Ceará', slug: 'ceara' },
    { name: 'Brasil', slug: 'brasil' },
    { name: 'Mundo', slug: 'mundo' },
    { name: 'Esportes', slug: 'esportes' },
    { name: 'Saúde', slug: 'saude' },
    { name: 'Entretenimento', slug: 'entretenimento' },
  ],

  feedSize: 40,        // notícias carregadas na página inicial
  pageSize: 12,        // notícias por "Carregar mais"
  cacheSeconds: 120,   // cache local para economizar leituras do Firestore
};

// Lista em vigor: começa com o fallback acima e pode ser substituída pela
// coleção `categories` (ver api.fetchCategories). Tudo que lê categorias
// — categoryBySlug, categoryByName e, via eles, render.categoryPath —
// usa esta lista; CONFIG.categories nunca muda e segue como fallback.
let currentCategories = CONFIG.categories;
export const getCategories = () => currentCategories;
export function setCategories(list) {
  if (Array.isArray(list) && list.length) currentCategories = list;
  return currentCategories;
}

export const categoryBySlug = (slug) => currentCategories.find((c) => c.slug === slug);
export const categoryByName = (name) => currentCategories.find((c) => c.name === name);