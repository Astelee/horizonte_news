# Horizonte News — Guia para IA

> **Revisado em:** 09/12/2026 (correção parcial da Etapa 8: §§ 2, 8, 19 e 21 e o índice
> da aba Atendimento re-verificados no código; as demais seções podem refletir setembro/2026)
>
> Este guia deve ser usado junto com `ESTRUTURA_PROJETO.md`. Ambos foram revisados com base no código atual do projeto.

---

## 1. Regra principal

Antes de criar ou alterar qualquer coisa:

1. Procure primeiro o arquivo e o serviço que já executam a função.
2. Prefira editar/reutilizar código existente.
3. Não crie sistemas paralelos para resolver algo que já existe.
4. Verifique dependências entre tela, provider, service, widget e Firestore.
5. Consulte `ESTRUTURA_PROJETO.md` antes de assumir que um arquivo existe.
6. Se a alteração envolver Firebase, consulte `firestore.rules`.
7. Se a alteração envolver notificações, verifique `notification_service.dart`, `app_notification_service.dart` e os serviços administrativos de push.
8. Se a alteração envolver notícias, verifique `NewsService`, `AdminNewsService` e `PostModel` antes de mexer no Blogger.
9. Preserve as funcionalidades existentes, salvo pedido explícito para removê-las.

---

# 2. Visão geral atual

O Horizonte News é um aplicativo Flutter focado em notícias de Horizonte e região, com:

- feed de notícias em Firestore;
- categorias e busca;
- matérias relacionadas;
- vídeos dentro das matérias;
- usuários via Firebase Auth;
- XP e níveis;
- badges/emblemas;
- ranking;
- check-in diário;
- favoritos;
- comentários e respostas;
- notificações internas e push;
- perfil e avatares;
- avatares animados Premium;
- planos PRO/ULTRA;
- anúncios AdMob/parceiros;
- painel administrativo;
- gerenciamento de notícias dentro do painel ADM;
- moderação de usuários e avatares;
- solicitações de assinatura;
- configurações globais e modo manutenção.

O mesmo ecossistema tem um **portal web** (`public/`, SPA sem framework) em
https://horizontenews.app.br, servido pelo Firebase Hosting com pré-render e feed
pelo Cloudflare Worker (`cloudflare/horizonte-worker/`): mesmas contas, XP,
níveis, ranking e notícias do app. O portal concede XP (via `/v1/xp/*`), conta
visualizações (`POST /v1/views`), mostra o ranking público Top 10 sem login
(`/ranking`) e lê as categorias da coleção `categories` do Firestore (com fallback
para a lista de `public/portal/js/config.js`).

---

# 3. Inicialização — `lib/main.dart`

O `main.dart` é o ponto de entrada.

A sequência atual é:

```text
WidgetsFlutterBinding.ensureInitialized()
        ↓
Firebase.initializeApp()
        ↓
AuthService.enforceRememberPreference()
        ↓
MobileAds.initialize()
NotificationService.init()
SoundService.init()
        ↓
MultiProvider
        ↓
HorizonteNewsApp
        ↓
DeepLinkService.init() após primeiro frame
        ↓
AuthGate
```

### Providers globais

```text
ThemeProvider
PostsProvider
FavoritesProvider
UserXpProvider
AdminProvider
```

Não duplicar esses providers em telas individuais sem necessidade.

### Autenticação

`_AuthGate` verifica `AppConfigService`.

Se o modo manutenção estiver ativo:

- usuário não autenticado → tela de manutenção;
- usuário autenticado que é admin → continua para o app/painel;
- usuário autenticado comum → tela de manutenção.

No fluxo normal:

- autenticado → Home;
- não autenticado → Login.

Ao detectar usuário autenticado, o app também chama:

```text
NotificationService.loginExternalUser(uid)
```

Ao sair da conta:

```text
NotificationService.logoutExternalUser()
```

Não remover esse comportamento ao alterar o fluxo de autenticação.

---

# 4. Notícias — regra importante

## Fonte atual

A fonte principal atual é:

```text
Firestore → noticias
```

O serviço principal é:

```text
lib/services/news_service.dart
```

Ele trabalha com notícias `publicado` e suporta:

- feed ao vivo;
- paginação por cursor;
- categorias;
- busca normalizada;
- busca por palavras;
- matéria por ID;
- matérias relacionadas.

### Admin

O painel possui:

```text
lib/features/admin/services/admin_news_service.dart
lib/features/admin/screens/tabs/news_tab.dart
lib/features/admin/screens/news_editor_screen.dart
```

O administrador pode:

- listar notícias;
- criar;
- editar;
- publicar;
- despublicar;
- excluir;
- reindexar campos de busca.

Ao publicar uma notícia pelo painel, o sistema pode disparar push via `PushNotificationService`.

### Blogger

Existe:

```text
lib/services/blogger_service.dart
lib/config/blogger_config.dart
```

Mas `BloggerService` é legado/compatibilidade/importação. **Não assumir que o feed atual usa Blogger.**

Se alguém pedir uma alteração no sistema de notícias, verificar primeiro `NewsService` e `AdminNewsService`.

---

# 5. Modelo de notícia

Arquivo:

```text
lib/models/post_model.dart
```

O modelo suporta, entre outros dados:

- título;
- resumo;
- conteúdo;
- URL;
- publicação/atualização;
- thumbnail;
- galeria;
- vídeo;
- enquadramento do vídeo;
- categorias;
- status;
- autor.

Status Firestore:

```text
publicado
rascunho
despublicado
```

---

# 6. Busca de notícias

A busca atual usa campos normalizados:

```text
tituloBusca
palavrasBusca
```

O utilitário é:

```text
lib/utils/search_normalizer.dart
```

Existe uma ação administrativa de reindexação para notícias antigas.

Não criar outro mecanismo de busca sem antes verificar esse sistema.

---

# 7. Usuários

O núcleo de progresso fica em:

```text
users_xp/{uid}
```

Também existem:

```text
users/{uid}              (legado: o app só apaga; não é mais público)
users_private/{uid}      (e-mail e data de nascimento — só dono e admin leem)
usernames/{uid}
admins/{uid}
suspensions/{uid}        (cada usuário lê só a própria)
banned_users/{uid}
```

`users_xp` é legível por TODO usuário logado (ranking, perfis, comentários).
Por isso e-mail e data de nascimento NÃO podem ficar nele — ver
`lib/services/private_profile_service.dart` (migração automática no login) e
`AdminEmailDirectory` (painel admin lê os e-mails de `users_private`).
A idade pública é a cópia `publicBirthDate`, que só existe com "Mostrar minha
idade" ligado.

Para alterações relacionadas ao usuário, verificar:

```text
lib/services/auth_service.dart
lib/providers/user_xp_provider.dart
lib/services/xp_service.dart
lib/screens/profile_screen.dart
lib/features/admin/services/admin_user_service.dart
```

---

# 8. Painel administrativo

Arquivo principal:

```text
lib/features/admin/screens/admin_panel_screen.dart
```

Abas atuais (10):

```text
0  Overview
1  Comments
2  Banned
3  Users
4  Poderes
5  News
6  Avatar approvals
7  Config
8  Ads bar
9  Support
```

Não assumir que o painel possui apenas as abas antigas de `overview/users/comments/banned/views/poderes`: não há aba "Views" (`views_tab.dart` é órfã) nem "Subscription requests".

---

# 9. Aba Usuários

Arquivos principais:

```text
lib/features/admin/screens/tabs/users_tab.dart
lib/features/admin/widgets/admin_user_tile.dart
lib/features/admin/services/admin_user_service.dart
```

O serviço já possui:

- listagem em tempo real;
- ordenação por `lastSeenAt`;
- suspensão/desbloqueio;
- dados brutos do usuário;
- alteração administrativa de nível;
- restauração do nível real;
- alteração administrativa de título/tag;
- restauração do título;
- concessão PRO/ULTRA;
- revogação Premium;
- sincronização de níveis;
- logs administrativos.

A `UsersTab` atualmente oferece pesquisa básica e cards de usuários.

Se a aba for ampliada, reutilizar `AdminUserService` e `AdminUserTile`. Não criar um segundo serviço de usuários.

---

# 10. Premium

Configuração central:

```text
lib/config/premium_config.dart
```

Tiers:

```text
none
pro
ultra
```

Os multiplicadores atuais são:

```text
none = 1x
pro  = 2x
ultra = 8x
```

Valem para leitura, comentário e compartilhamento (e o evento de XP soma por
cima). NÃO valem para o TEMPO ONLINE, que é sempre exatamente 2 XP por minuto
(`XpService.addXpForTime` / `creditOnlineTime` passam `applyMultipliers: false`),
nem para missões, check-in e XP de curtida.

A validade considera `premiumExpiresAt`.

O admin pode conceder/revogar Premium por:

```text
lib/features/admin/services/admin_user_service.dart
```

Não alterar os campos Premium diretamente de uma tela sem respeitar as regras do Firestore.

O usuário NUNCA grava `premiumTier`/`premiumExpiresAt`/`premiumTrial`/
`premiumSource`/`premiumPurchaseHash` (as regras recusam). Quem libera Premium:
- o backend (Cloudflare Worker, `/v1/billing/verify` + avisos RTDN do Google),
  que só grava depois de consultar a Google Play Developer API; ou
- um administrador (manual — `grantPremium`, que apaga `premiumSource`).
Sem `BACKEND_URL` no build, o app usa o fluxo antigo (solicitação pendente em
`subscriptionRequests` + aprovação do admin).

---

# 11. Avatares

Fotos do usuário:

```text
avatar_upload_service.dart
avatar_approval_service.dart
admin_avatar_approval_service.dart
```

O fluxo de foto envolve aprovação administrativa.

Avatares animados Premium:

```text
config/premium_avatars_config.dart
widgets/premium_avatars.dart
screens/premium_avatar_gallery_screen.dart
```

Catálogo atual:

- Nova Aurora
- Fênix Elétrica
- Lobo Espectral
- Cristal Quântico
- Águia Solar
- Serpente Aurora

---

# 12. XP, níveis e check-in

Arquivos principais:

```text
lib/services/xp_service.dart
lib/providers/user_xp_provider.dart
lib/config/badge_config.dart
lib/widgets/badge_widgets.dart
lib/widgets/level_up_overlay.dart
lib/services/checkin_service.dart
lib/screens/checkin_screen.dart
lib/widgets/checkin_calendar.dart
```

Antes de alterar nível/XP:

1. verificar `XpService`;
2. verificar `UserXpProvider`;
3. verificar `firestore.rules`;
4. verificar testes de XP;
5. verificar overrides administrativos.

O painel administrativo possui sincronização de níveis.

---

# 13. Comentários

Arquivo visual principal:

```text
lib/widgets/comments_section.dart
```

Admin:

```text
lib/features/admin/services/admin_comment_service.dart
lib/features/admin/screens/tabs/comments_tab.dart
```

Estrutura:

```text
comments/{postId}/postComments/{commentId}
  ├── replies/{replyId}
  └── likes/{likerId}
```

Respostas possuem suas próprias curtidas.

O sistema atual suporta:

- comentários;
- respostas;
- edição do próprio comentário;
- curtidas;
- contadores;
- notificações;
- exclusão pelo autor/admin;
- XP por interações.

Ao alterar comentários, conferir também as regras do Firestore.

---

# 14. Notificações

Existem dois níveis:

### OneSignal

```text
lib/services/notification_service.dart
lib/features/admin/services/push_notification_service.dart
```

Usado para push.

### Notificações internas

```text
lib/services/app_notification_service.dart
lib/models/notification_model.dart
lib/screens/notifications_screen.dart
```

A coleção é:

```text
notifications
```

O sistema também usa External ID do OneSignal baseado no UID do Firebase para direcionamento individual.

Não remover o login/logout do OneSignal do `_AuthenticatedGate`.

---

# 15. Configuração global

Arquivo:

```text
lib/services/app_config_service.dart
```

Documento:

```text
app_config/global
```

Configurações atuais:

- `maintenanceMode`;
- `maintenanceMessage`;
- `commentsEnabled`;
- `adsBarMode`;
- `adsPartnerName`;
- `adsPartnerImageUrl`;
- `adsPartnerLinkUrl`.

Modos de anúncio:

```text
admob
partner
off
```

---

# 16. Firestore

Antes de criar/alterar uma coleção:

1. procure a coleção no código;
2. procure a coleção em `firestore.rules`;
3. confira quem pode ler/escrever;
4. confira se existem subcoleções;
5. atualize as regras junto com o schema, se necessário.

Coleções principais atuais:

```text
admins
app_config
users_xp
users
suspensions
banned_users
usernames
avatarApprovals
post_views
post_shares
admin_logs
comments
notifications
presence
subscriptionRequests
noticias
```

Subcoleções importantes:

```text
users_xp/{uid}/checkins
post_views/{postId}/viewers
comments/{postId}/postComments/{commentId}/replies
comments/{postId}/postComments/{commentId}/likes
comments/{postId}/postComments/{commentId}/replies/{replyId}/likes
```

---

# 17. Cloud Functions

**Não existe `functions/` neste pacote atual.**

Não criar ou documentar Cloud Functions como se já existissem.

**Existe um backend em Cloudflare Workers** (plano gratuito) em
`cloudflare/horizonte-worker/` — não é Cloud Functions (que exige plano Blaze).
Ele envia os pushes do OneSignal (a chave REST só existe nele), valida compras
do Google Play, e credita o XP de curtida recebida. O app só o usa quando o
build recebe `--dart-define=BACKEND_URL=...` (`BackendClient.isConfigured`);
sem isso, tudo continua no modo antigo. Detalhes: `cloudflare/horizonte-worker/README.md`.

---

# 18. Uploads e mídia

Cloudinary:

```text
avatar_upload_service.dart
cloudinary_upload_service.dart
cloudinary_url_utils.dart
```

Vídeos:

```text
widgets/post_video_player.dart
features/admin/widgets/video_frame_editor.dart
```

Existe suporte a vídeo dentro das matérias, mas **não existe uma tela pública independente de vídeos**.

---

# 19. Rotas atuais

Definidas em:

```text
lib/config/app_routes.dart
```

Rotas principais:

```text
/
/category
/post-detail
/search
/favorites
/contact
/settings
/login
/register
/forgot-password
/profile
/admin-panel
/most-read
/horizon-now
/events
/ranking
/checkin
/premium
/premium-avatars
/notifications
/pet
/support
```

Ao criar uma tela nova, verificar primeiro se a navegação existente pode ser reutilizada.

---

# 20. Sistemas que NÃO existem

Não assumir que existam:

- sistema de amigos;
- sistema de chat;
- `chat_screen.dart`;
- sistema social de amizade;
- `videos_screen.dart` como tela independente.

Existe suporte a vídeo em notícias, então não confundir as duas coisas.

Também existe editor de notícias no painel administrativo:

```text
news_editor_screen.dart
```

Portanto, não afirmar que o projeto não possui editor administrativo.

---

# 21. Regra para alterações

Ao implementar uma funcionalidade:

1. Identifique os arquivos existentes.
2. Reutilize services/providers/widgets existentes.
3. Evite duplicação.
4. Não crie uma segunda fonte de verdade para o mesmo dado.
5. Preserve Firebase/Auth/Firestore.
6. Preserve XP e níveis.
7. Preserve comentários e respostas.
8. Preserve notificações.
9. Preserve Premium/assinaturas.
10. Preserve aprovação de avatares.
11. Não altere regras de segurança sem verificar o impacto.
12. Se houver alteração de schema Firestore, atualize `firestore.rules`.
13. Se houver alteração no fluxo de notícias, verifique `NewsService` e `AdminNewsService`.
14. Se houver alteração na autenticação, verifique `main.dart`, `AuthService` e OneSignal.
15. Se mudar JavaScript do portal (`public/portal/js/`), atualize a data em `?v=AAAAMMDD`
    dos `<script>` em `public/index.html` — sem isso, visitantes veem o JS antigo por
    até 4h por causa do cache do navegador (o `Cache-Control` do Firebase é
    sobrescrito pelo `browser_cache_ttl` da zona na Cloudflare).

---

# 22. Regra para resposta da IA

Antes de executar uma alteração relevante, informar de forma objetiva:

- arquivos que serão alterados;
- motivo de cada alteração;
- impacto esperado;
- dependências afetadas;
- se há mudança no Firestore;
- se há mudança nas regras.

Depois da alteração, informar:

- arquivos efetivamente alterados;
- funcionalidades implementadas;
- limitações/dados que não existem atualmente;
- necessidade ou não de alteração no Firebase.

Não afirmar que uma função foi implementada se ela apenas foi planejada.

---

# 23. Princípio final

**O código atual é a fonte de verdade.**

Se este guia, `ESTRUTURA_PROJETO.md` e o código entrarem em conflito, primeiro verificar o código e depois atualizar a documentação.
---

## Atendimento privado (chat usuário ↔ equipe)

Detalhes, limites e publicação em `SUPORTE_ATENDIMENTO.md`. Resumo para IA:

- Conversa única por usuário: `support_conversations/{uid}` + `messages/{id}`.
  Quem envia grava mensagem + resumo no MESMO batch; as regras exigem os dois.
- Push do atendimento: com `BACKEND_URL`, o servidor (`/v1/notify/support`) confere a
  mensagem e envia só para os UIDs de `support_config/agents.notifyUids` (não depende de
  tag no aparelho). Sem `BACKEND_URL`: modo antigo — sai do app de quem envia
  (`AppNotificationService.sendSupportPush`) e a equipe é alcançada pela tag OneSignal
  `support_agent=1`.
- Tela única do chat: `lib/screens/support_chat_screen.dart` (usuário e atendente).
- Botão flutuante único: `lib/widgets/support_fab.dart` via `MaterialApp.builder`;
  lista de telas em `SupportFabOverlay.visibleRoutes`.
- Aba "Atendimento" do painel ADM = índice 9 (`SupportLauncher.adminInboxTab`).
- `firestore.rules` NÃO tem mais leitura pública geral: coleção nova precisa de regra explícita.

---

## Emblemas 3D (conquistas)

Só aparência — regras de desbloqueio continuam em `XpService._checkAchievements`
e `getAllAchievements` (não alterados).

- `lib/config/badge_3d_config.dart`: material, símbolo e raridade VISUAL de cada
  conquista (a raridade não vai para o Firebase), critérios e progresso (só lê dados).
- `lib/widgets/medal_3d_painter.dart`: renderização 3D por código (camadas em Z com
  `Matrix4` de perspectiva; lateral com espessura, fundo rebaixado, símbolo extrudado,
  verso). Sem imagens nem motor 3D.
- `lib/widgets/medal_3d_widgets.dart`: `Medal3D` (animada), `Medal3DMini` (ao lado do
  nome), `MedalGrid` (perfil), `showMedalViewer` (janela com giro por arrasto) e
  `Medal3DPerf` (reduz o detalhe sozinho se o aparelho não acompanhar).
- Conquista nova (ainda não "vista") toca a animação de entrada uma vez; o controle de
  "vistas" fica em SharedPreferences (`medals_seen_<uid>`), não no Firebase.
- Ícone/id novo de conquista sem entrada em `Badge3DConfig._specs` usa uma medalha
  derivada das cores de `BadgeConfig` (nunca fica sem renderizar).

---

# 25. Identidade visual compartilhada (paridade site↔app — Etapa 1)

Auditoria comparativa completa em `AUDITORIA_PARIDADE_2026-12-09.md`
(o que existe, o que é parcial e o que falta, por tela — base das Etapas 2–6).

- O padrão visual do portal vive em `public/portal/css/portal.css`, seção
  "Identidade visual compartilhada": tokens espelhando
  `lib/config/app_colors.dart` (preto `#000` + laranja `#FF6B00`, gradientes,
  bordas luminosas, raios 20/16/14 px). Antes de criar um componente web novo,
  reutilize esses tokens e as classes existentes (`.card`, `.row`, `.badge`,
  `.panel`, `.pf-*`, `.ns-*`); não crie uma segunda identidade.
- O pré-render do Worker (`cloudflare/horizonte-worker/src/portal.js`)
  injeta `.row`, `.card`, `.badge`, `.rank-list`, `.article`, `.cover` e
  `.prose` no HTML — nenhuma classe nova pode ser exigida por essa marcação.
  O teste `tests/portal/identity.test.mjs` trava essa cobertura.
- CSP: nada de scripts externos novos nem JS inline; JS novo do portal entra
  como `type="module"` com `?v=AAAAMMDD` em `public/index.html` — o CSS
  também é versionado (`portal.css?v=`).
- Telas do app sem equivalente web (ordem das próximas etapas): perfil
  completo (Etapa 2 — entregue), pets + ranking com pódio (Etapa 3 —
  entregue: pódio Top 3 com coroa, barra "minha posição", partículas,
  PetInline/selo de assinante, pet em destaque animado — detalhes em
  `AUDITORIA_PARIDADE_2026-12-09.md`, seção Etapa 3), comentários
  (Etapa 4 — entregue: mesmo sistema do app em `comments/{postId}/
  postComments` + `replies` + `likes`, com curtidas, respostas, edição,
  exclusão, moderação de admin e denúncias em `comment_reports` — detalhes
  em `AUDITORIA_PARIDADE_2026-12-09.md`, seção Etapa 4; as regras de
  `comment_reports` precisam ser publicadas manualmente no Console),
  notificações, favoritos (só local, como o app), configurações,
  atendimento, Premium, check-in dedicado (Etapa 5 — entregue: central de
  notificações com sino no cabeçalho, favoritos em `localStorage`,
  check-in com calendário/marcos/cofre de recompensas, chat de suporte,
  telas Premium e Minha assinatura, configurações e página `/mais-lidas` —
  detalhes em `AUDITORIA_PARIDADE_2026-12-09.md`, seção Etapa 5).
  "Horizonte Agora" e "Eventos" são stubs ("Em breve") no próprio app —
  não criar equivalente web. Histórico de leitura não existe nem no app
  (as estatísticas vivem no perfil) — não criar tela de histórico.
- Cada tela nova da Etapa 5 vive num módulo próprio em
  `public/portal/js/` (`notifications.js`, `favorites.js`, `checkin.js`,
  `support.js`, `premium.js`, `settings.js`, `mostread.js`) com o CSS
  exportado e injetado na primeira montagem (`<style id="<modulo>-css">`,
  CSP permite `style-src 'unsafe-inline'`); as rotas ficam em `app.js`
  (`viewNotifications`, `viewFavorites`, `viewCheckin`, `viewSupport`,
  `viewPremium`, `viewSubscription`, `viewSettings`, `viewMostRead`) e os
  itens do drawer voltaram à ordem do app em `drawer-model.js`.
- Travas honestas da Etapa 5 (não contornar): recuperação de check-in de
  não-Premium exige anúncio no app — o portal nunca chama
  `/v1/xp/checkin/recover` para não-assinante; o portal não tem push web
  (configurações não tem interruptor falso — os alertas chegam pelo app);
  compra/cancelamento Premium só no app/Google Play (o portal só exibe e
  redireciona); favoritos são só locais (`hn:favorites`).

# 24. Segurança, backend e auditoria (nov/2026)

Resumo do que mudou na auditoria (relatório completo em `AUDITORIA_2026-11.md`):

**Regras do Firestore (`firestore.rules`) — leia antes de criar coleção/campo novo**
- `users_xp`: o dono só altera o que lhe cabe. `totalXp` só sobe (máx. +1000 por
  gravação), `level` nunca passa do que o XP permite (tabela copiada de
  `XpService.xpRequiredForLevel` — mantida igual por `test/backend_contract_test.dart`),
  campos de premium/override de admin só admin/backend. Ninguém escreve no XP de OUTRA
  pessoa (o +5 de curtida vem do backend).
  LIMITE CONHECIDO: XP é calculado no aparelho; um app adulterado ainda ganha XP no ritmo
  máximo por gravação. Eliminar isso exige creditar todo XP no backend.
- Check-in: data validada contra o relógio do servidor (`request.time`, ±1 dia de fuso);
  recuperação só de dias passados do mês atual; um documento por dia.
- Comentários: suspensão/ban imposta nas regras; envio = batch com `users_xp.lastCommentAt`
  (mín. 10 s entre envios, evita duplicata/spam); `likesCount`/`repliesCount` só mudam junto
  da curtida/resposta correspondente (`lastReplyId`); nível/conquistas exibidos precisam bater
  com o usuário.
- `post_views`/`post_shares`: contador só sobe com o documento do leitor/marca do usuário no
  mesmo batch. `post_views/*/viewers` guarda e-mail: só dono e admin leem.
- Notificações internas amarradas a um fato real (curtida/resposta existente, id determinístico).
- `billing_purchases` e `xp_ledger`: só o backend (regra padrão nega todo cliente).

**Atenção ao publicar:** as regras novas exigem a versão nova do app (envio de comentário em
batch, marca anti-spam, check-in com data do servidor...). Publique o app ANTES das regras.

**Testes:** `flutter test` (app), `cd tests/firestore_rules && npm install && npm test`
(emulador do Firestore) e `cd cloudflare/horizonte-worker && npm test` (backend). O CI
(`.github/workflows/ci.yml`) roda os três.