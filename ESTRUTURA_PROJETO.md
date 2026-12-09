# Horizonte News — Estrutura atual do projeto

Flutter / Android — documento revisado a partir do código presente neste pacote.

> **Última varredura:** 09/12/2026 (correção parcial da Etapa 8: §§ 2, 3, 8, 15, 16 e 18
> re-verificados no código; as demais seções ainda refletem setembro/2026 e podem
> estar desatualizadas)
> 
> Este arquivo descreve o estado real do projeto nesta versão. Não usar versões antigas desta documentação para assumir que um arquivo, tela ou serviço existe.

---

## 1. Arquivo principal e inicialização

```text
lib/main.dart
```

O `main.dart` atualmente:

- inicializa o Firebase com `FirebaseOptions`;
- aplica `AuthService.enforceRememberPreference()` antes do `runApp`;
- inicializa AdMob em segundo plano;
- inicializa OneSignal por `NotificationService`;
- inicializa `SoundService`;
- registra os Providers globais:
  - `ThemeProvider`
  - `PostsProvider`
  - `FavoritesProvider`
  - `UserXpProvider`
  - `AdminProvider`
- inicia `HorizonteNewsApp`;
- configura `navigatorKey` por `AppNavigator`;
- aplica tema claro/escuro conforme `ThemeProvider`;
- usa localização `pt-BR`;
- configura as rotas de `AppRoutes`;
- inicia `DeepLinkService` após o primeiro frame;
- possui `_AuthGate`, que verifica configuração global/manutenção;
- durante manutenção, usuários administradores continuam acessando o painel;
- `_AuthenticatedGate` reage ao `FirebaseAuth.authStateChanges()`;
- quando há usuário logado, inicializa XP/admin e associa o UID ao OneSignal como External ID;
- quando não há usuário logado, reseta o estado administrativo e desassocia o OneSignal.

### Fluxo de entrada

```text
main()
  ↓
Firebase.initializeApp()
  ↓
enforceRememberPreference()
  ↓
AdMob + OneSignal + SoundService (sem bloquear o boot)
  ↓
MultiProvider
  ↓
HorizonteNewsApp
  ↓
AuthGate
  ├── manutenção ativa → verifica admins/{uid}
  └── fluxo normal → FirebaseAuth
        ├── logado → Home
        └── não logado → Login
```

---

## 2. Estrutura real de diretórios

```text
.
├── .github/
│   └── workflows/
│       ├── build_apk.yml
│       ├── ci.yml
│       ├── deploy_hosting.yml
│       └── deploy_worker.yml
│
├── android/
│   ├── build.gradle
│   ├── gradle.properties
│   ├── settings.gradle
│   ├── gradle/wrapper/gradle-wrapper.properties
│   └── app/
│       ├── build.gradle
│       ├── google-services.json
│       └── src/main/
│           ├── AndroidManifest.xml
│           ├── kotlin/com/astelee/horizonte_news/MainActivity.kt
│           └── res/
│               ├── drawable/
│               │   ├── launch_background.xml
│               │   └── splash.png
│               ├── values/
│               │   ├── colors.xml
│               │   └── styles.xml
│               └── values-v31/styles.xml
│
├── assets/
│   ├── ads/parceiros/parceiro_1.png
│   ├── images/icon_app.png
│   ├── icons/
│   └── sounds/
│       ├── ambient.mp3
│       └── ranking.mp3
│
├── cloudflare/
│   └── horizonte-worker/
│       ├── src/ (Worker: portal, notify, billing, xp, views, share, scheduled...)
│       ├── test/ (12 arquivos de teste)
│       ├── wrangler.toml
│       └── README.md
│
├── lib/
│   ├── ads/
│   ├── config/
│   ├── features/admin/
│   ├── models/
│   ├── providers/
│   ├── screens/
│   ├── services/
│   ├── utils/
│   ├── widgets/
│   └── main.dart
│
├── public/ (portal web: index.html, noticia/, portal/js/, portal/css/)
│
├── test/ (7 arquivos)
│   ├── backend_contract_test.dart
│   ├── badge_config_test.dart
│   ├── checkin_recovery_rules_test.dart
│   ├── checkin_reminder_plan_test.dart
│   ├── checkin_streak_test.dart
│   ├── widget_test.dart
│   └── xp_service_test.dart
│
├── tests/
│   ├── firestore_rules/ (testes das regras do Firestore)
│   └── portal/ (16 arquivos .test.mjs)
│
├── AUDITORIA_2026-11.md
├── ESTRUTURA_PROJETO.md
├── GUIA_DA_IA.md
├── SUPORTE_ATENDIMENTO.md
├── firestore.indexes.json
├── firestore.rules
├── firebase.json
└── pubspec.yaml
```

### Importante

**Não existe a pasta `functions/` neste pacote.** A documentação antiga que dizia existir `functions/index.js` estava desatualizada.

Também não há `README` com conteúdo relevante no pacote atual.

---

# 3. Configurações — `lib/config/`

```text
app_colors.dart
app_links_config.dart
app_navigator.dart
app_routes.dart
app_theme.dart
badge_3d_config.dart
badge_config.dart
checkin_rewards_config.dart
level_badge_config.dart
name_style_config.dart
pet_config.dart
premium_avatars_config.dart
premium_config.dart
```

### Responsabilidades

- `app_colors.dart` — identidade visual e cores globais.
- `app_links_config.dart` — configuração de App Links Android.
- `app_navigator.dart` — `navigatorKey` global.
- `app_routes.dart` — rotas principais do aplicativo.
- `app_theme.dart` — temas claro/escuro.
- `badge_3d_config.dart` — emblemas 3D (medalhas) exibidos no perfil.
- `badge_config.dart` — níveis, títulos/emblemas e configurações relacionadas.
- `checkin_rewards_config.dart` — recompensas e bônus de marco do check-in diário.
- `level_badge_config.dart` — selos visuais de nível.
- `pet_config.dart` — os 30 pets, um por nível (nome, descrição, cores).
- `premium_config.dart` — tiers `none`, `pro` e `ultra`, multiplicadores de XP, selo e regras de leitura do Premium.
- `name_style_config.dart` — modelo `NameStyle` (cor, efeitos combináveis e intensidade), enums `NameEffect`/`NameIntensity`, catálogo de cores `NameColors` e leitura segura do estilo a partir de `users_xp/{uid}` (`NameStyle.fromUserData`).
- `premium_avatars_config.dart` — catálogo de avatares animados Premium.

### Premium atual

```text
none → multiplicador XP 1x
pro  → multiplicador XP 2x
ultra → multiplicador XP 8x
```

O tier é lido de `users_xp/{uid}` e `premiumExpiresAt` é considerado na validade.

---

# 4. Models — `lib/models/`

```text
category_model.dart
notification_model.dart
post_model.dart
```

- `CategoryModel` — categorias.
- `AppNotificationModel` / `NotificationType` — notificações internas.
- `PostModel` — notícias, incluindo status, galeria, vídeo e configuração de enquadramento do vídeo.

`PostModel` possui suporte antigo a JSON do Blogger, mas o caminho principal atual do aplicativo é Firestore.

---

# 5. Providers — `lib/providers/`

```text
favorites_provider.dart
posts_provider.dart
theme_provider.dart
user_xp_provider.dart
```

- `PostsProvider` — feed, stream das notícias recentes, paginação, categorias, busca e vídeos.
- `FavoritesProvider` — favoritos.
- `ThemeProvider` — tema.
- `UserXpProvider` — XP, nível, progresso e atualização de atividade.

Também existe:

```text
lib/features/admin/providers/admin_provider.dart
```

Responsável pelo estado de administrador, papel do admin e logs administrativos.

---

# 6. Telas principais — `lib/screens/`

```text
category_screen.dart
checkin_screen.dart
contact_screen.dart
events_screen.dart
favorites_screen.dart
forgot_password_screen.dart
home_screen.dart
horizon_now_screen.dart
login_screen.dart
most_read_screen.dart
name_style_screen.dart
notifications_screen.dart
post_detail_screen.dart
premium_avatar_gallery_screen.dart
premium_screen.dart
profile_screen.dart
ranking_screen.dart
register_screen.dart
search_screen.dart
settings_screen.dart
splash_screen.dart
```

### Funcionalidades existentes

- Home/feed de notícias.
- Categorias.
- Detalhes de notícia.
- Busca.
- Favoritos.
- Mais lidas.
- Horizonte Agora.
- Eventos.
- Ranking.
- Check-in diário e recuperação de dia perdido.
- Perfil.
- Configurações.
- Notificações.
- Login/cadastro/recuperação de senha.
- Premium.
- Galeria de avatares Premium.
- Personalização do nome para assinantes (`name_style_screen.dart`).
- Splash.

---

# 7. Serviços — `lib/services/`

```text
app_config_service.dart
app_notification_service.dart
auth_service.dart
avatar_approval_service.dart
avatar_upload_service.dart
blogger_service.dart
checkin_service.dart
cloudinary_upload_service.dart
deep_link_service.dart
favorites_service.dart
name_style_service.dart
news_service.dart
notification_service.dart
purchase_service.dart
rewarded_ad_service.dart
sound_service.dart
subscription_request_service.dart
xp_service.dart
```

### Pontos importantes

- `auth_service.dart` — Firebase Auth, login/logout e preferência de lembrar login.
- `name_style_service.dart` — grava/remove `users_xp/{uid}.nameStyle` (personalização do nome); recusa salvar sem assinatura vigente.
- `news_service.dart` — fonte atual de notícias publicadas no Firestore (`noticias`).
- `blogger_service.dart` — integração antiga/compatibilidade com Blogger; não assumir que ele seja a fonte atual do feed.
- `notification_service.dart` — OneSignal, permissão de push, External ID e preferências de push.
- `app_notification_service.dart` — central de notificações internas/individuais via Firestore + OneSignal.
- `xp_service.dart` — XP, níveis, conquistas e recompensas.
- `checkin_service.dart` — calendário/check-in e recuperação.
- `purchase_service.dart` — fluxo de compras/in-app purchase.
- `subscription_request_service.dart` — solicitações de assinatura/Premium para aprovação administrativa.
- `avatar_upload_service.dart` / `cloudinary_upload_service.dart` — upload de imagens para Cloudinary.
- `avatar_approval_service.dart` — fila de aprovação de fotos de perfil.
- `app_config_service.dart` — modo manutenção, comentários e configuração da barra de anúncios.
- `deep_link_service.dart` — links/deep links e abertura de matérias.
- `rewarded_ad_service.dart` — anúncios recompensados.
- `sound_service.dart` — sons e preferências de áudio.

---

# 8. Administração — `lib/features/admin/`

## Tela principal

```text
admin_panel_screen.dart
```

O painel possui **10 abas** (`TabController(length: 10)`):

```text
0  Central de Controle (Visão geral)
1  Comentários
2  Banidos
3  Usuários
4  Níveis & XP (Poderes — só vitrine visual de pets/auras)
5  Publicações (Notícias)
6  Fotos Pendentes (aprovação de avatar)
7  Configurações
8  Barra de Anúncios
9  Atendimento
```

Não há aba "Visualizações" nem "Solicitações de assinatura": `views_tab.dart`
existe mas é órfã (não instanciada no painel) e não existe tela de solicitações
de assinatura (os pedidos vivem na coleção `subscriptionRequests`).

## Abas

```text
screens/tabs/
├── overview_tab.dart
├── comments_tab.dart
├── banned_tab.dart
├── users_tab.dart
├── poderes_tab.dart
├── news_tab.dart
├── avatar_approvals_tab.dart
├── config_tab.dart
├── ads_bar_tab.dart
└── support_tab.dart
```
(`views_tab.dart` existe no mesmo diretório mas é órfão: não é instanciado.)

## Serviços administrativos

```text
admin_avatar_approval_service.dart
admin_comment_service.dart
admin_config_service.dart
admin_dashboard_service.dart
admin_news_service.dart
admin_support_service.dart
admin_user_service.dart
admin_views_service.dart
push_notification_service.dart
```

## Widgets administrativos

```text
admin_avatar_approval_tile.dart
admin_banned_tile.dart
admin_comment_tile.dart
admin_shared_widgets.dart
admin_subscription_request_tile.dart
admin_user_tile.dart
ban_user_dialog.dart
dashboard_widgets.dart
premium_grant_dialog.dart
video_frame_editor.dart
```

### Administração de usuários atualmente existente

`AdminUserService` já possui suporte para:

- stream dos usuários por `users_xp`;
- acompanhamento de `lastSeenAt`;
- suspender usuário;
- remover suspensão;
- consultar dados brutos do usuário;
- override administrativo de nível;
- restaurar nível real;
- override administrativo de título/tag;
- restaurar título real;
- conceder PRO/ULTRA com data de expiração;
- revogar Premium;
- sincronizar níveis de todos os usuários;
- registrar ações em `admin_logs`.

A `UsersTab` atual ainda é uma listagem relativamente simples com busca por nome/e-mail e cards `AdminUserTile`. Isso é uma área que pode ser expandida sem criar um novo sistema paralelo.

---

# 9. Notícias — fonte atual

O sistema atual **não deve ser descrito como dependente exclusivamente do Blogger**.

A fonte pública atual é:

```text
Firestore → noticias
```

`NewsService` lê somente notícias com:

```text
status == publicado
```

O feed usa:

- stream das notícias recentes;
- paginação por cursor;
- busca normalizada;
- categorias;
- matérias relacionadas;
- suporte a vídeos.

O painel administrativo possui `AdminNewsService` e `NewsEditorScreen`, portanto existe **editor de notícias dentro do painel ADM**.

`BloggerService` permanece no projeto para compatibilidade/importação, mas não deve ser tratado como fonte principal atual sem verificar o código.

---

# 10. Comentários e notificações

Comentários ficam em:

```text
comments/{postId}/postComments/{commentId}
```

Respostas ficam em:

```text
comments/{postId}/postComments/{commentId}/replies/{replyId}
```

Curtidas possuem subcoleções `likes`.

O sistema atual contempla:

- criação;
- respostas;
- edição do próprio comentário;
- curtidas/descurtidas;
- contadores;
- exclusão pelo autor/admin;
- XP relacionado a interações;
- notificações individuais para respostas/curtidas.

---

# 11. Firebase / Firestore

Coleções atualmente referenciadas pelo código/regras:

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

Existem também subcoleções, como:

```text
users_xp/{uid}/checkins
post_views/{postId}/viewers
comments/{postId}/postComments/{commentId}/replies
comments/{postId}/postComments/{commentId}/likes
comments/{postId}/postComments/{commentId}/replies/{replyId}/likes
```

A segurança está em:

```text
firestore.rules
```

**Sempre verificar e alterar as regras junto com qualquer mudança de schema ou coleção.**

---

# 12. Integrações externas

### Firebase

- Firebase Core
- Firebase Auth
- Cloud Firestore
- Firebase Analytics

### OneSignal

- Push de notícias.
- Push individual por External ID.
- Notificações relacionadas a comentários/interações.

### Google AdMob

Inicializado no `main.dart` e usado pelo sistema de anúncios.

### Cloudinary

Usado para uploads de imagens de avatar e recursos relacionados.

### Google Play Billing

O projeto possui `in_app_purchase` e `PurchaseService`.

### Blogger

`BloggerService` permanece para compatibilidade/legado. A leitura pública atual de notícias usa `NewsService` + Firestore.

---

# 13. Anúncios

```text
lib/ads/
├── ad_config.dart
└── hybrid_banner_ad.dart
```

A configuração global em `app_config/global` suporta os modos:

```text
admob
partner
off
```

Há também assets de parceiros em:

```text
assets/ads/parceiros/
```

---

# 14. Avatares e perfil

Existem dois sistemas distintos que trabalham juntos:

### Avatar do usuário

```text
app_avatar.dart
avatar_approval_service.dart
avatar_upload_service.dart
```

Fotos podem passar por aprovação administrativa antes de serem publicadas.

### Avatares animados Premium

```text
premium_avatars_config.dart
premium_avatars.dart
premium_avatar_gallery_screen.dart
```

Atualmente existem 6 avatares configurados:

- Nova Aurora
- Fênix Elétrica
- Lobo Espectral
- Cristal Quântico
- Águia Solar
- Serpente Aurora

### Nome personalizado de assinante

```text
name_style_config.dart      (lib/config)   modelo, cores e leitura do estilo
name_effects.dart           (lib/widgets)  relógio compartilhado + 4 efeitos
styled_user_name.dart       (lib/widgets)  widget central que desenha o nome
name_style_service.dart     (lib/services) salvar / remover nameStyle
name_style_screen.dart      (lib/screens)  seletor de personalização
```

- **Onde fica salvo:** `users_xp/{uid}.nameStyle` = `{ color, effects[], intensity }`. Pertence ao dono do nome, então todo mundo vê o mesmo visual (comentários, respostas, Ranking, Perfil, Configurações e painel administrativo).
- **Quem desenha o nome:** sempre `StyledUserName`. Sem estilo, sem assinatura vigente ou plano vencido → é um `Text` comum (visual padrão). O selo (`SubscriberBadge`) fica ao lado, fora deste widget.
- **Efeitos atuais:** brilho pulsante, gradiente animado, partículas e raios de energia; podem ser combinados. Intensidade: discreta, normal ou intensa.
- **Desempenho:** um único `Ticker` (`NameEffectClock`) para o app inteiro, limitado a ~30 FPS, que só roda enquanto há nome animado na tela; texto medido uma vez; respeita "reduzir animações" do sistema e pausa quando a tela está coberta.
- **Efeito novo:** adicionar em `NameEffect` (`name_style_config.dart`), criar a camada em `name_effects.dart` e registrar em `NameEffectRegistry.layers`. O seletor lista o efeito automaticamente (ícone/descrição opcionais em `name_style_screen.dart`).

**Seletor — `NameStyleScreen` (`lib/screens/name_style_screen.dart`):**

- Aberto pelo botão (ícone de paleta) ao lado do nome em `profile_screen.dart`. Assinante ativo (`tier != none` e `premiumExpiresAt` não vencido) → abre o seletor; não assinante → `AppRoutes.premium`. Tocar no próprio nome continua abrindo a edição do texto.
- Prévia fixa no topo usando `StyledUserName` (tamanho do perfil e tamanho de comentários/ranking), atualizada a cada toque.
- Seções: cor (`NameColors.all`), efeitos combináveis (`NameEffect.values`) e intensidade (`NameIntensity.values`, ativa só com pelo menos um efeito).
- **Salvar** → `NameStyleService.save`; **Restaurar padrão** → confirmação + `NameStyleService.reset`. Nada é gravado antes disso.
- Não usa rota nomeada: é aberta com `MaterialPageRoute` a partir do Perfil.

---

# 15. Widgets reutilizáveis — `lib/widgets/`

```text
app_avatar.dart
app_confirm_dialog.dart
app_drawer.dart
app_messenger.dart
avatar_crop_screen.dart
badge_widgets.dart
breaking_news_banner.dart
category_bar.dart
centered_name_row.dart
checkin_calendar.dart
checkin_reward_painters.dart
comments_section.dart
featured_carousel.dart
frame_rarity_tag.dart
hn_fire_logo.dart
level_aura.dart
level_badge_painters.dart
level_up_overlay.dart
medal_3d_painter.dart
medal_3d_widgets.dart
name_effects.dart
news_card.dart
notification_bell.dart
pet_art_kit.dart
pet_creatures_air_sea.dart
pet_creatures_land.dart
pet_creatures_myth.dart
pet_painters.dart
post_video_player.dart
premium_avatars.dart
premium_profile_section.dart
profile_edit_sheets.dart
relative_time_text.dart
styled_user_name.dart
subscriber_badge.dart
support_fab.dart
xp_event_banner.dart
```

Antes de criar um widget novo, verificar se um desses já pode ser reutilizado.

---

# 16. Utils — `lib/utils/`

```text
cloudinary_url_utils.dart
initials_helper.dart
plain_text_html_converter.dart
search_normalizer.dart
```

---

# 17. Assets

```text
assets/images/icon_app.png
assets/icons/
assets/sounds/ambient.mp3
assets/sounds/ranking.mp3
assets/ads/parceiros/parceiro_1.png
```

---

# 18. Testes

```text
test/ (7 arquivos: backend_contract_test.dart, badge_config_test.dart,
checkin_recovery_rules_test.dart, checkin_reminder_plan_test.dart,
checkin_streak_test.dart, widget_test.dart, xp_service_test.dart)
tests/firestore_rules/ (testes das regras, via emulador)
tests/portal/ (16 arquivos .test.mjs)
cloudflare/horizonte-worker/test/ (12 arquivos, 174 testes)
```

Ao alterar XP, badges ou comportamento estrutural, verificar os testes correspondentes.

---

# 19. O que NÃO existe

Nesta versão, não assumir que existam os seguintes sistemas:

- sistema de amigos;
- sistema de chat;
- `chat_screen.dart`;
- sistema social de amizade;
- uma tela pública de vídeos independente (`videos_screen.dart`).

**Atenção:** existe `PostVideoPlayer` e existe suporte a vídeos dentro das notícias. Isso não significa que exista uma seção independente de vídeos.

Também **existe editor administrativo de notícias** (`news_editor_screen.dart`), portanto não afirmar que `post_editor_screen.dart` seja necessário ou que o painel não tenha editor.

---

# 20. Regra de manutenção desta documentação

Quando o projeto mudar estruturalmente:

1. atualizar `ESTRUTURA_PROJETO.md`;
2. atualizar `GUIA_DA_IA.md`;
3. confirmar os nomes reais dos arquivos;
4. verificar dependências entre serviços, telas e Firestore;
5. remover da documentação qualquer sistema que tenha sido excluído;
6. não documentar como existente uma função apenas planejada.