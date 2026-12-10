# Auditoria de paridade site ↔ app — Etapa 1

**Data:** 09/12/2026
**Repositório:** https://github.com/Astelee/horizonte_news
**Branch auditada:** `main`
**HEAD:** `4734423` — "Merge pull request #15 from Astelee/etapa-8-higiene-seguranca"
**Método:** leitura real de código (app Flutter + portal + Worker), seguindo as
referências obrigatórias do briefing. Nenhum arquivo do app Flutter foi
modificado — só leitura. Afirmações de ausência significam "não encontrado por
leitura/grep no repositório auditado", não prova de inexistência em produção.
**Base anterior:** `~/workspace/horizonte-audit/AUDITORIA_2026-12-09.md`
(auditoria de 09/12/2026 sobre o HEAD `819fd67`); os itens 1–7 dela já foram
entregues nas Etapas 0–8 e não são repetidos aqui, salvo quando afetam a paridade.

## 1. Identidade visual do app (a referência)

Fonte de verdade: `lib/config/app_colors.dart` e `lib/config/app_theme.dart`.

| Token | Valor | Uso |
|---|---|---|
| `primaryOrange` | `#FF6B00` | cor principal, CTAs, selos |
| `primaryOrangeLight` | `#FF8C3A` | gradientes, hover |
| `primaryOrangeDark` | `#CC4400` | gradiente vertical |
| `accentOrange` | `#F57C00` | acento secundário |
| `emergencyRed` | `#E53935` | alertas |
| `backgroundDark` | `#000000` | fundo (preto absoluto) |
| `backgroundCard` | `#0F0F0F` | cartões |
| `backgroundElevated` | `#1A1A1A` | superfícies elevadas |
| `surfaceDark` | `#141414` | cartões do tema escuro |
| `borderDark` / `borderSubtle` | `#222222` / `#1E1E1E` | bordas |
| `borderGlow` / `borderOrange` | `rgba(255,107,0,.20)` / `.40` | bordas luminosas |
| `textPrimary` / `textSecondary` / `textMuted` | `#FFFFFF` / `#AAAAAA` / `#555555` | textos |

Gradientes do app: laranja horizontal `#FF6B00 → #FF8C3A` (botões, selos);
vertical `#FF6B00 → #CC4400`; `cardOverlay` transparente → `rgba(0,0,0,.85)`
sobre imagens; `drawerGradient` `#100800 → #000000` (diagonal); `glowOrange`
radial `rgba(255,107,0,.33) → transparente`. Tema escuro AMOLED; AppBar preta;
raios típicos: painéis 20 px, cartões 16 px, telhas 14 px, pílulas 999 px.

**Drawer** (`lib/widgets/app_drawer.dart`, 1.247 linhas): gradiente
`#0A0200 → #050505`, partículas animadas em canvas, brilho laranja pulsante
na borda direita (1,5 px, gradiente vertical), brilho radial no topo, logo com
anel giratório (sweep gradient) + sombra pulsante, título "HORIZONTE" em
gradiente `#FF6D00 → #FFB74D → #FF6D00` + "NEWS" cinza claro + selo
"JORNALISMO INDEPENDENTE" com ponto pulsante, seções "MENU PRINCIPAL" /
"SUPORTE" / "ADMINISTRAÇÃO" (título laranja 9 px, letter-spacing, traço à
esquerda), telhas com entrada escalonada (60 ms por item), item ativo com
gradiente laranja + borda + ponto luminoso, selos `_XpBadge` (Nv.) em "Meu
Perfil", `_StreakBadge` (fogo) em "Check-in Diário", `_SupportBadge` em
"Atendimento", `_AdminBadge` no painel admin (só para admins), rodapé
"Versão 1.0.1 © Horizonte News 2026". Itens: Início, Meu Perfil, Pet,
Check-in Diário, Ranking, Notícias Salvas, Pesquisar, Mais Lidas |
Atendimento, Fale Conosco, Configurações | Painel Administrativo (admin).

**Avatar e aura** (`lib/widgets/app_avatar.dart`, `lib/widgets/level_aura.dart`):
foto circular com borda laranja opcional; aura por nível com 10 raridades
(COMUM → INCOMUM → RARO → ESPECIAL → ÉPICO → HEROICO → LENDÁRIO → MÍTICO →
SUPREMO → HORIZONTE ELITE), 3 cores por faixa, 3 tiers por faixa, ciclo de
12 s, partículas/rai os/cometas conforme a raridade. O portal já porta isso
fielmente (`public/portal/js/aura.js`, `levels.js`).

**Nome personalizado** (`lib/widgets/name_effects.dart` + `name_style_config.dart`):
cor por preset + efeitos glow (respira ~1,9 s), gradiente animado, partículas
flutuantes e raios — com um único relógio compartilhado (~30 fps). O portal já
porta isso (`public/portal/js/name-style.js`, classes `.ns-*`).

**Pets** (`lib/config/pet_config.dart`, `lib/widgets/pet_painters.dart`,
`lib/screens/pet_screen.dart`): 30 pets, um por nível (Raposa Aurora nv. 1 …
Dragão Cósmico nv. 30), cada um com cor primária própria; arte desenhada em
código. O portal recria em canvas (`pets-art.js`, `pets-data.js`, `pets.js`).

**Emblemas/medalhas** (`lib/widgets/badge_widgets.dart`,
`lib/config/badge_config.dart`, `medal_3d_*`): conquista = disco com gradiente
da conquista, borda luminosa (lendário: borda 1,5 px + glow 25%), bloqueada =
`#0D0D0D` + cadeado; `PetInline` = pílula com a cor do pet (fundo 10%, borda
45%, glow 10%); cada nível tem cor, título (Visitante → Horizonte Supremo),
ícone e gradiente próprios — o círculo cromático inteiro, sem repetição.
Raridade de nível: 1–3 COMUM, 4–6 INCOMUM, 7–9 RARO, 10–12 ESPECIAL, 13–15
ÉPICO, 16–18 HEROICO, 19–21 LENDÁRIO, 22–24 MÍTICO, 25–27 SUPREMO, 28–30
HORIZONTE ELITE.

**Ranking** (`lib/screens/ranking_screen.dart`, 1.186 linhas): pódio Top 3 com
medalhas ouro `#FFD700` / prata `#B0BEC5` / bronze `#CD7F32`, coroa no 1º
lugar, lista Top 100, barra fixa "minha posição", partículas de fundo e som
de ranking. Ordenação só por `totalXp`.

**Comentários** (`lib/widgets/comments_section.dart`, 2.870 linhas): botão de
alternância com contador, lista com avatar+aura do autor, nome com efeitos,
`PetInline`, texto com "ver mais", curtidas (+5 XP ao autor, via Worker),
respostas (com curtidas próprias), edição do próprio comentário, exclusão
(autor/admin), menu, sheet de perfil do autor ao tocar o avatar, banner de
resposta, barra de entrada fixa com avatar, aviso quando comentários
desligados (`app_config/global.commentsEnabled`), cooldown de 10 s entre
envios, XP +20 por comentário. Dados: `comments/{postId}/postComments/{id}`
+ `replies/{id}` + `likes/{uid}` — regras do Firestore já existem.

## 2. Mapa tela a tela — app × portal

Legenda: ✅ existe · 🟡 parcial · ❌ não existe no portal · ⏸️ stub no próprio app.

| Tela / função do app | Portal | Status e detalhe |
|---|---|---|
| Home / feed | `/` | ✅ Hero carrossel, seções por categoria, Vídeos, "Mais acessadas", busca, "Carregar mais". Diferenças: sem pull-to-refresh; `loadMore` exige clique extra vazio quando o total é múltiplo exato de 12 (bug B1 da auditoria anterior, ainda presente). |
| Matéria | `/materia/:id/:slug` | 🟡 Conteúdo, galeria, legenda, vídeo, relacionadas, share, progresso de leitura, XP de leitura/share, views. **Falta: comentários (Etapa 4).** Sem botão de favoritar na matéria. |
| Categoria | `/categoria/:slug` | ✅ Pré-render + grade, com categorias dinâmicas (coleção `categories`). |
| Busca | `/busca` | ✅ Sem paginação (máx. 40) — igual ao app (o app também não pagina a busca local). |
| Vídeos | `/videos` | ✅ Página própria com `fetchVideos()`. |
| Mais Lidas | `most_read_screen.dart` | 🟡 Só como sidebar "Mais acessadas" na home e na matéria; **não há página dedicada** `/mais-lidas` (o drawer mapeia para `/`). |
| Perfil | `/perfil` | 🟡 Avatar+aura, nome estilizado, pílula Nv.+título, selo de raridade, cartão XP, pet, estatísticas, missões, emblemas, check-in. **Falta: prévia do próximo nível (o que desbloqueia — `BadgeConfig.nextLevelUnlock`), seção Premium, ações de conta do app (alterar nome/ID, mostrar idade, sair, excluir conta)** — Etapa 2. |
| Pets | `/pets` | ✅ 30 pets, herói do pet equipado, grade, modal de detalhe, equipar via `equippedPetId`. |
| Ranking | `/ranking` | 🟡 Top 10 público sem login + Top 100 logado. **Falta: pódio Top 3 (ouro/prata/bronze + coroa), barra "minha posição", partículas** — Etapa 3. |
| Check-in diário | `/perfil` (botão) | 🟡 O botão faz o check-in e mostra XP/sequência/recompensa. **Falta: tela dedicada** com calendário mensal, marcos de recompensa (Faísca → Sol do Horizonte), recuperação de dia perdido, recompensas equipáveis — Etapa 5. |
| Comentários | — | ❌ **Não existe no portal.** É a Etapa 4 (prioridade máxima do briefing). Reutilizar `comments/{postId}/postComments` e as regras existentes; nada de coleção paralela. |
| Notificações | — | ❌ **Não existe no portal.** App: `notifications_screen.dart` (internas + suporte), coleção `notifications`, regras já existem — Etapa 5. |
| Notícias Salvas (favoritos) | — | ❌ **Não existe no portal.** No app é **só local** (`FavoritesProvider` + `FavoritesService` com SharedPreferences — não sincroniza com o servidor). No portal o equivalente é `localStorage`, sem backend — Etapa 5. |
| Configurações | — | ❌ **Não existe no portal.** App: `settings_screen.dart` — conta (nome, ID, mostrar idade), notificações, dados/cache, aparência, sobre/termos, sair, excluir conta — Etapa 5. |
| Atendimento (chat de suporte) | `/contato` (página estática) | 🟡 A página de contato existe (WhatsApp/e-mail/Instagram), mas **não há o chat**. App: `support_chat_screen.dart`, `support_conversations/{uid}` + `messages/{id}`, regras já existem, push via Worker `/v1/notify/support` — Etapa 5. |
| Premium | — | ❌ **Não existe no portal.** App: `premium_screen.dart` — planos PRO/ULTRA, tabela comparativa, compra via Google Play (`/v1/billing/*`). O portal já respeita o Premium (nome estilizado é Premium-gated), mas não há tela de planos — Etapa 5. |
| Histórico / estatísticas | `/perfil` (grade) | 🟡 **Não há tela dedicada de histórico nem no app**: as estatísticas vivem no perfil (`_buildStatsGrid`: lidas, compartilhadas, comentários, tempo online, sequência, conquistas) e o portal já espelha a grade. Histórico de leitura não existe em nenhuma das superfícies. |
| Horizonte Agora / Eventos | — | ⏸️ **Stub no próprio app**: as duas telas só mostram "Em breve". Nada a espelhar; não entram nas etapas. |
| Fale Conosco | `/contato` | ✅ Equivalente existe. |
| Login / cadastro / recuperar senha / completar perfil | `/entrar`, `/cadastro`, `/recuperar-senha`, `/completar-perfil` | ✅ Com Google sign-in no portal (assimetria conhecida: o app só tem e-mail/senha — B9 da auditoria anterior). |
| Painel admin | — | ❌ Não existe versão web. **Fora do escopo do briefing** (as 10 abas do app não estão nas etapas 2–6); registrar como futuro, não como pendência destas etapas. |

### Gaps de navegação (drawer)

O drawer logado do portal omite, com motivo registrado em
`drawer-model.js`: Notícias Salvas (não existe), Configurações (não existe),
Fale Conosco (duplicaria Atendimento → `/contato`) e Administração (sem
detecção de admin no portal). Quando as telas da Etapa 5 existirem, os itens
voltam ao drawer na mesma ordem do app.

### O que já estava certo antes desta etapa (não refeito)

Drawer logado igual ao app (PR #3), pets com os 30 (PR #4), perfil com
missões/emblemas/nome (PR #5), ranking público Top 10 (PR #10), views
(PR #11), pré-render home/categorias (PR #12), legenda de foto (PR #13),
agendamento/autores (PR #14), CSP/HSTS (PR #15), categorias dinâmicas (PR #9),
XP no portal (PR #2). A Etapa 1 não duplica nada disso.

## 3. O que a Etapa 1 entregou (identidade visual)

Padrão visual compartilhado documentado no topo de
`public/portal/css/portal.css` ("Identidade visual compartilhada"), espelhando
`lib/config/app_colors.dart`:

- **Tokens**: `--or #ff6b00`, `--or-l #ff8c3a`, `--or-d #cc4400`,
  `--bg #000`, `--card #0f0f0f`, `--surface #141414`, `--elev #1a1a1a`,
  `--line #222`, `--glow rgba(255,107,0,.35)` + novos `--r-lg 20px`,
  `--grad-brand`, `--grad-brand-135` e `--shadow-glow-lg`.
- **Cabeçalho**: logo com brilho laranja pulsante (espelha o anel do drawer
  do app); "Horizonte" em texto gradiente `#FF6D00 → #FFB74D → #FF6D00`
  (mesmo ShaderMask do título do drawer do app); linha gradiente sob o header
  mantida.
- **Navegação de categorias**: item ativo vira pílula com gradiente laranja
  (como a categoria selecionada no app); no celular, fade nas bordas indica
  a rolagem horizontal.
- **Menu lateral**: fundo com brasas estáticas (radial-gradients laranja),
  borda direita luminosa pulsante (espelha o brilho animado do app),
  entrada escalonada dos itens do menu logado, título do drawer em gradiente.
- **Cartões**: zoom suave da imagem no hover, elevação de 2 px, gradiente
  `cardOverlay` na base da imagem, selo de categoria com gradiente, títulos
  com limite de 3 linhas e resumo com 2 (grade alinhada).
- **Botões**: pressão (scale .98) no `:active`, como o InkWell do app.
- **"Mais acessadas"**: Top 3 com medalhas ouro/prata/bronze
  (`#FFD700`/`#B0BEC5`/`#CD7F32`), mesmas cores do pódio do app.
- **Compatibilidade preservada**: nenhuma classe nova é exigida pela marcação
  do pré-render — o Worker (`portal.js`: `listRow`, `listCard`,
  `renderPostPage`, `renderHomePage`, `renderCategoryPage`) e o cliente
  (`render.js`) continuam usando as mesmas classes; teste de cobertura em
  `tests/portal/identity.test.mjs`. Nada de scripts externos novos nem JS
  inline (CSP intacta); só CSS alterado + `?v=20261209` no `<link>` do CSS em
  `public/index.html`.

## 4. Lista priorizada para as próximas etapas

**Etapa 2 — Perfil completo.** Prévia do próximo nível com
`nextLevelUnlock` (o que desbloqueia); seção Premium no perfil; ações de
conta (alterar nome/ID, mostrar idade, sair, excluir conta — espelhar as
regras do `settings_screen.dart` e do `profile_screen.dart`,
`_buildAccountActions`); alinhar `getAllAchievements()` (só 10 visíveis, ~20
desbloqueáveis — M6 da auditoria anterior).

**Etapa 3 — Pets + ranking.** Pódio Top 3 no `/ranking` (ouro/prata/bronze +
coroa no 1º, como `_PodiumSpot`); barra fixa "minha posição"
(`_MyPositionBar`); partículas de fundo; no `/pets`, revisar detalhes do
`_PetDetailSheet` do app contra o modal do portal.

**Etapa 4 — Comentários (prioridade máxima do briefing).** Reutilizar
`comments/{postId}/postComments/{id}` + `replies` + `likes` e as regras
existentes; nada de coleção paralela. Espelhar `comments_section.dart`:
alternância com contador, lista com avatar+aura + nome com efeitos +
`PetInline`, curtidas (+5 XP ao autor via `/v1/xp/like`), respostas, edição,
exclusão, sheet de perfil do autor, barra de entrada fixa, aviso de
comentários desligados, cooldown de 10 s, XP +20. Pré-render: o texto dos
comentários não precisa ir no HTML do Worker (são interativos e mudam sempre);
só garantir que a seção não quebre o `renderPostPage`.

**Etapa 5 — Demais telas.** Ordem sugerida pelo impacto: (1) check-in
dedicado — calendário mensal, marcos de recompensa, recuperação de dia,
recompensas equipáveis (`checkin_service.dart`,
`checkin_rewards_config.dart`); (2) notificações — lista interna +
suporte, coleção `notifications` (regras prontas); (3) atendimento — chat
`support_conversations/{uid}` + `messages/{id}` (regras e Worker prontos);
(4) favoritos — `localStorage`, mesma semântica local do app (nada de
backend); (5) Premium — tela de planos PRO/ULTRA + compra (depende de
`billing` — no portal, compra é via app; a tela pode vender pelo Play);
(6) configurações — conta, notificações, dados/cache, sobre, sair/excluir;
(7) página dedicada `/mais-lidas` (hoje só sidebar). Ao criar cada tela,
devolver o item ao drawer logado na ordem do app.

**Etapa 6 — Testes.** Cobrir as telas novas (comentários, check-in,
notificações, suporte, favoritos, Premium, configurações) no mesmo padrão de
`tests/portal/`; incluir o portal no `ci.yml` (lacuna conhecida: `ci.yml`
não roda `tests/portal/` — só Worker, Firestore rules e Flutter).

## 5. Riscos e notas de compatibilidade

- **Pré-render**: qualquer marcação nova nas próximas etapas precisa
  continuar compatível com `portal.js` (o Worker injeta `.row`, `.card`,
  `.badge`, `.rank-list`, `.article`, `.cover`, `.prose` no HTML). Classes
  novas de telas interativas (comentários etc.) vivem só no JS do portal.
- **CSP**: nada de scripts externos novos nem JS inline; novos arquivos JS do
  portal entram como `type="module"` com `?v=` em `public/index.html`.
- **Cache**: `browser_cache_ttl` da zona é 300 s; mesmo assim, versionar
  JS/CSS com `?v=AAAAMMDD` ao alterar (GUIA_DA_IA.md §21).
- **Favoritos locais**: o app guarda favoritos só no aparelho; o portal deve
  fazer o mesmo (`localStorage`) — favoritos não aparecem no outro aparelho
  nem no outro login, por desenho.
- **Auth assimétrica**: Google sign-in existe no portal, não no app (B9).
  Nada a mudar nesta etapa; registrar para não "corrigir" por engano.
- **Horizonte Agora / Eventos**: stubs ("Em breve") no app — não criar
  equivalente web até o app ter conteúdo.

---

## Etapa 2 — perfil completo (2026-12-09, PR a abrir)

Fecha o §4 (perfil): prévia do próximo nível, seção Premium e ações de conta,
na ordem do app (Premium → cartão de XP → prévia → estatísticas → missões →
emblemas → ações de conta). Nada do que já existia foi removido.

- **Prévia do próximo nível**: `levels.js` ganha `LEVEL_COLORS`,
  `LEVEL_GRADIENTS`, `levelColor`, `levelGradient` e `nextLevelUnlock`
  (cópia exata de `BadgeConfig`); `profile-sections.js` ganha
  `nextLevelPreviewHtml(progresso)`. No nível 30, card "Nível máximo
  alcançado!" em vez de repetir o nível atual. Adaptação: o círculo do app
  mostra o ícone FontAwesome do nível; o portal mostra o número do próximo
  nível (não usa FontAwesome).
- **Premium**: `premiumSectionHtml(doc)` — sem plano, banner "Seja Premium"
  (gradiente dourado `#F2B705→#E08E00`); com plano, cartão "Minha assinatura"
  com o selo do tier (PRO azul / ULTRA dourado) e a validade em DD/MM/AAAA.
  Regra de vigência reutilizada de `name-style.js` (`isPremiumActive`).
  O Premium é gerenciado no app (Google Play): o portal não vende nem
  inventa planos; não há tela de assinatura no portal (Etapa 5).
- **Ações de conta**: `accountActionsHtml()` + fiação em `auth-ui.js` —
  editar nome (`updateDisplayName`: Auth + `users_xp`), editar ID
  (`changeUsername`: reserva o novo, libera o antigo e grava, no mesmo
  batch), "Mostrar minha idade" (`setShowAge` + `getPrivateProfile`;
  sem data salva, pede a data antes de ativar, mínimo 16 anos), sair com
  a confirmação do app ("Sair da conta?") e excluir a conta com a
  confirmação do app. A exclusão vive em `account-delete.js` (novo módulo,
  o único lugar do portal que apaga dados): mesma ordem do app
  (comentários → visualizações → compartilhamentos → logs → identidade →
  check-ins → perfil → Auth), com a checagem de login recente (< 4 min)
  ANTES de apagar qualquer coisa. `firebase.js` continua sem
  `deleteDoc/updateDoc` (guarda em `security.test.mjs`).
- **Ajustes visuais da verificação ao vivo da Etapa 1** (mesma PR):
  pílula da categoria ativa com o gradiente vivo do botão Buscar
  (`var(--grad-brand)`); barra de rolagem do drawer no tema escuro
  (fina, laranja) + borda direita laranja garantida; zoom do hover dos
  cards de 1.05 para 1.1.

## Etapa 3 — pets + ranking (2026-12-09, PR a abrir)

Fecha o §4 (pets + ranking): pódio Top 3, barra "minha posição",
partículas, PetInline/selo de assinante nas linhas, nome estilizado no
ranking e animação do pet em destaque. Nada do que já existia foi removido.

- **Pódio** (`public/portal/js/ranking.js` + `auth-ui.js`): Top 3 na ordem
  visual do app (2º, 1º, 3º), com coroa no 1º (dourada, com brilho), medalhas
  `#FFD700`/`#B0BEC5`/`#CD7F32`, avatares 76/58/52, colunas 142/110/92,
  entrada elástica escalonada (150 + posição × 120 ms), nome estilizado,
  selo de assinante, XP e PetTag (nome do pet em maiúsculas — o
  `FrameRarityTag` atual do app já é o nome do pet, não a raridade).
- **Lista (4º em diante)**: mesma linha do app — avatar com aura, nome
  estilizado (cor/efeitos, via `parseNameStyle` + `paintNameCanvases`),
  selo de assinante, tag "VOCÊ", PetInline (miniatura do pet + nome na cor
  do pet) e `@usuário · Nível X · Título` (o app não mostra o @, mas o
  portal o mantém como identidade). Entrada escalonada (40 ms por linha,
  teto de 500 ms). Cabeçalho "CLASSIFICAÇÃO GERAL" + "Top N" e botão
  "Atualizar ranking" (recarrega sem sair da tela; no Top 10 público usa
  `fetchPublicRanking({ force: true })`, que ignora o cache local de 120 s).
- **Barra "SUA POSIÇÃO"**: fixa (sticky) no rodapé da página, só quando o
  usuário logado está no Top 100 a partir do 4º lugar (igual ao app,
  `myIndex >= 3`); no pódio ou fora da lista, não aparece. A lista ganha
  84 px de respiro embaixo quando a barra existe.
- **Partículas**: canvas fixo atrás do conteúdo com 35 brasas subindo
  (laranja → vermelho) + orbe laranja no topo, espelhando o
  `_RankingParticlePainter` (mesma semente 77, ciclo de 10 s); sem movimento
  reduzido, quadro estático; para ao sair da rota.
- **Pets**: herói e detalhe agora animam (ciclo de 5 s, quadro inicial
  0.12, como o `PetDisplay` do app — `pets-art.js` já aceitava
  `opts.time`); os 30 cartões da grade ficam estáticos (custo de bateria).
  Detalhe com brilho da cor do pet atrás da arte (herói também). O modal já
  tinha a alça, o canvas de 180 px e o botão EQUIPAR PET do
  `_PetDetailSheet`; nada mais faltava ali.
- **Worker**: `/portal-ranking.json` passa a projetar também
  `equippedPetId` (campo público de exibição — o app mostra o PetInline
  para todo mundo no ranking). Nome estilizado e selo de assinante NÃO vão
  para o Top 10 público (decisão da PR #10: nunca dados de Premium no
  ranking público; o `nameStyle` só é aplicado com assinatura vigente, e o
  portal não receberia o tier para decidir) — eles aparecem no Top 100
  logado, que lê os docs completos do Firestore. Até o deploy do Worker,
  o Top 10 público segue sem o pet (o portal usa o fallback do nível).
- **Sem áudio**: o app toca `ranking.mp3` em loop; o portal não tem o
  arquivo nem o toca (não é um recurso de dados — registrado, não é falha).

## Etapa 4 — comentários (2026-12-09, PR a abrir)

Fecha o §4 (comentários, prioridade máxima do briefing): o portal agora tem
o mesmo sistema do app nas matérias (`/materia/:id/:slug`), reutilizando
`comments/{postId}/postComments` + `replies` + `likes` e as regras
existentes — nada de coleção paralela. Nada do que já existia foi removido.

- **Estrutura (existente, reutilizada)**: `comments/{postId}/postComments/{id}`
  com `replies/{id}` e `likes/{uid}`; notificações em
  `notifications/{reply_…|like_…}` (ids determinísticos, iguais ao app);
  `suspensions/{uid}` e `admins/{uid}` para os bloqueios e a moderação.
- **Leitura**: botão "Comentários (N)" / "Comentar" com o contador exato
  (raízes + Σ repliesCount, query sem limite) e lista com os 50 mais
  recentes, em tempo real (onSnapshot), como o app. Ocultos (`hidden`)
  filtrados no cliente; admin os vê com selo "Oculto".
- **Autor ao vivo**: nível, foto, avatar premium, pet, conquistas, nome
  estilizado e selo de assinante vindos de `users_xp/{uid}` (1 listener por
  autor, com cache — igual ao app), com fallback no snapshot congelado do
  comentário. Tile com avatar+aura, nome, `@id · Nível · Título`,
  PetInline, "EU", "editado" e "ver mais" acima de 1500 caracteres.
- **Enviar**: batch atômico igual ao app (item + repliesCount/lastReplyId
  no pai + `users_xp.lastCommentAt`), cooldown de 10 s, checagem de
  `app_config/global.commentsEnabled` e de suspensão antes de enviar.
  XP +20 via `POST /v1/xp/comment` (uma vez por envio) e notificação de
  resposta (doc + `POST /v1/notify/comment`, kind reply).
- **Curtir**: transação (doc `likes/{uid}` + `likesCount` ±1 juntos), sem
  auto-curtida; +5 XP ao autor via `POST /v1/xp/like` e notificação
  (doc + push, kind like; reabrir ao curtir de novo). Descurtir não tira XP.
- **Editar/excluir**: só o autor edita (texto/editado/editadoAt); exclusão
  autor ou admin (com confirmação); excluir resposta decrementa o contador
  no mesmo batch, com `lastReplyId` — tudo como o app e como as regras
  exigem.
- **Moderação (admin)**: detecção via `admins/{uid}` (legível pelo próprio
  dono, igual a `isAdmin()`); ocultar/restaurar (`hidden`/`hiddenAt`,
  igual ao `AdminCommentService`) e excluir qualquer comentário.
- **Denúncias**: o app NÃO tem fluxo de denúncia (só moderação no painel
  ADM — verificado por grep em `lib/` e em `firestore.rules`). O briefing
  pede "Denúncias e moderação", então o portal cria `comment_reports`
  (nova coleção, com regras + testes no emulador): id determinístico
  `report_{post}_{item}_{denunciante}` = 1 denúncia por usuário/item,
  motivo em lista fixa, alvo precisa existir, só admin lê e muda o
  andamento. **Pendente: publicar as regras** (Console → Firestore →
  Regras, ou `firebase deploy --only firestore:rules`) — sem isso, a
  denúncia falha com permissão negada em produção e a UI avisa.
- **Perfil do autor**: sheet ao tocar avatar/nome (avatar, nome estilizado,
  selo, @, idade se pública, PetInline, XP, conquistas) — igual ao
  `_CommentUserProfileSheet`. Deep-link `?c=<comentário>&r=<resposta>`
  abre expandido e destaca o item (contrato para a central de
  notificações da Etapa 5).
- **Sem Worker novo**: `/v1/xp/comment`, `/v1/xp/like` e
  `/v1/notify/comment` já existiam (PR #2 e notificações) — nenhum deploy
  de Worker é necessário nesta etapa. O pré-render (`renderPostPage`)
  ganhou só o ponto de montagem vazio `<section id="comments">`; o texto
  dos comentários não vai no HTML (interativo, muda sempre).
- **Adaptações**: a barra de entrada do app é fixa no rodapé da tela; no
  portal o compositor fica em fluxo, no topo da seção (a página web tem
  rolagem própria). As respostas só assinam o listener quando a thread é
  expandida (o app assina ao montar o tile).
- **Testes**: `tests/portal/comments.test.mjs` (helpers puros + guardas de
  escrita) e `security.test.mjs` (comments.js); regras de denúncia em
  `tests/firestore_rules/rules_hardening.test.js` (emulador — ver CI).

## Etapa 5 — demais telas (2026-12-09, PR a abrir)

Fecha o §4 (demais telas): notificações, favoritos, check-in dedicado,
atendimento, Premium, configurações e `/mais-lidas`. Nada do que já existia
foi removido; o drawer logado voltou à ordem do app. Sem Worker novo e sem
mudança de regras — todos os endpoints e coleções já existiam.

- **Notificações** (`notifications.js`, `/notificacoes`): mesma coleção
  `notifications` do app (query `recipientUserId`, ordem por `createdAt`
  desc, limite 100), em tempo real; marca tudo como lido ao abrir (como o
  app) + botão "Marcar tudo como lido"; linha do atendimento no topo quando
  há não-lidas (`support_conversations/{uid}.unreadUser`); tocar abre a
  matéria com o deep-link `?c=<comment>&r=<reply>` da Etapa 4. Sino no
  cabeçalho (`#nbell`, `initNotificationBell`) com badge de não-lidas
  (notificações + atendimento, como o `NotificationBell` do app). Adaptação:
  o tile usa foto ou iniciais, sem aura/nome estilizado (o `avatarHtml` de
  `auth-ui.js` não é importável em Node).
- **Favoritos** (`favorites.js`, `/favoritos`): só locais, como o app
  (`localStorage`, chave `hn:favorites`, snapshots `{id, title, summary,
  category, cover, publishedAt, author}` — nunca conteúdo integral); botão
  de marcador na matéria (`.favslot`, pintado via `favoriteButtonHtml` +
  `toggleFavoriteForPost`); lista com `row()`, remover por item, estado
  vazio com os textos do app. Sem backend, sem login.
- **Check-in** (`checkin.js`, `/check-in`): herói (sequência, "DIAS
  SEGUIDOS", recorde, progresso até o próximo marco), calendário mensal
  (de `users_xp/{uid}/checkins/{yyyy-MM-dd}`, estados done/recovered/
  today/missed/future/beforeStart, navegação de mês), botão de check-in
  (`POST /v1/xp/checkin`, já existia), banner de recuperáveis e trilha de
  progresso; cofre com as 8 recompensas do catálogo exato
  (`checkin_rewards_config.dart`, marcos 3/5/7/10/14/18/24/último dia do
  mês, último marco dinâmico por calendário real) com arte em canvas
  simplificada e equipar via `users_xp.equippedCheckinRewardId` (campo
  fora de `xpProtectedKeys()`, sem mudança de regras; trava de desbloqueio
  client-side igual à do app). Recuperação: Premium recupera na hora via
  `POST /v1/xp/checkin/recover` (só dia passado do mês atual, +10 XP, sem
  bônus); não-Premium NUNCA chama o endpoint — o app exige anúncio
  recompensado, que não existe na web, então o portal explica e aponta
  para o app/Premium. O perfil ganhou o link "Ver calendário, marcos e
  recompensas →".
- **Atendimento** (`support.js`, `/atendimento`): mesma estrutura do app
  (`support_conversations/{uid}` + `messages/{id}`), lado usuário apenas;
  batch exato do `SupportChatService` (mensagem + resumo da conversa no
  mesmo batch, `unreadAgent` +1, `status: open`, `awaitingReply: true`) e
  push via `POST /v1/notify/support {conversationId, messageId}` (contrato
  confirmado no Worker — `notify.js` lê a mensagem e monta o texto);
  seletor de categoria na primeira mensagem (5 categorias do app);
  boas-vindas e fora de horário de `support_config/public` (9h–18h seg–sex
  por padrão); responder com citação, copiar, "Enviando"/"Falha ao enviar"
  + tentar de novo, limpar conversa (só esconde para o usuário),
  marcar lidas ao abrir. Mensagens imutáveis (regras): o portal só
  atualiza o documento da conversa. Divergências registradas: a nota de
  fora de horário aparece sempre que fora do horário (o app só mostra
  após um envio, 1x a cada 6h); sem paginação de mensagens antigas e sem
  rascunho persistido (o app tem); sem o toggle de prévia do push.
- **Premium** (`premium.js`, `/premium` e `/minha-assinatura`): planos com
  os dados exatos do app (PRO R$ 14,99/mês, 2x XP; ULTRA R$ 39,99/mês,
  8x XP; features e tabela comparativa copiadas; preços apresentados como
  preço da Google Play); banner de assinante ativo; CTA "Assinar pelo
  aplicativo" (o portal não vende — compra/cancelamento só no app/Google
  Play); `/minha-assinatura` lê `POST /v1/billing/status` (plano, estado,
  início, vencimento, renovação, cancelamento, carência, espera, concessão
  manual) com fallback para os campos de `users_xp` e botão "Gerenciar
  assinatura" para a Play.
- **Configurações** (`settings.js`, `/configuracoes`): seções do app —
  Conta (nome/ID/idade linkam para `/perfil`, sem duplicar os editores),
  Notificações (SEM interruptor falso: o portal não tem push web — linha
  informativa + "Baixar o app"), Dados e armazenamento (Economia de dados
  `hn:data_saver` — real: `picture()` limita a 400 px; Reprodução
  automática `hn:autoplay` always/wifi/never — real: o carrossel respeita;
  Limpar dados em cache — apaga só as `hn:*` do sessionStorage, nunca
  favoritos nem login), Sobre (Termos, Privacidade, Versão 1.0.1), Sessão
  (Sair com confirmação; Excluir conta linka para `/perfil`).
- **Mais Lidas** (`mostread.js`, `/mais-lidas`): ranking dedicado com
  `fetchMostReadWithViews(20)` (novo em `api.js`, caminho REST de
  `post_views` orderBy `totalViews` + batchGet — o Worker `tipo=mais`
  devolve no máximo 6 sem contagem); coroa no 1º, medalhas ouro/prata/
  bronze no Top 3; comentários por post somados como no app (raízes + Σ
  `repliesCount`), preenchidos de forma progressiva.
- **Histórico/estatísticas**: sem tela dedicada — não existe nem no app
  (as estatísticas vivem no perfil, já espelhado). Nada criado.
- **Sem Worker novo**: `/v1/xp/checkin`, `/v1/xp/checkin/recover`,
  `/v1/notify/support` e `/v1/billing/status` já existiam.
- **Testes**: 7 módulos novos com testes próprios (notificações 13,
  favoritos 16, check-in 20, suporte 18, Premium 15, configurações 11,
  mais lidas 10) + `tests/portal/etapa5.test.mjs` (integração: rotas,
  drawer, sino, favoritar na matéria, economia de dados, autoplay, guardas
  de segurança dos módulos novos) + `drawer.test.mjs` atualizado (ordem do
  app). Portal 279/279, Worker 174/174.

## Correções pós-verificação final (2026-12-09, PR a abrir)

Defeitos encontrados na verificação visual final no navegador (Etapa 6):

- **Vídeo quebrado na matéria (defeito real)**: a matéria do Diadema
  (`KDNBplW3NlOP0Fo4qsYH`) tem `videoUrl` no Cloudinary que existe e
  responde 200, mas com codec HEVC (`video/mp4;codecs=hvc1`) — o Chrome
  não decodifica HEVC e o player ficava em 0:00 com "Não foi possível
  abrir a mídia". Correção no portal (`api.js`, função pura `webVideoUrl`,
  aplicada em `toPost`): vídeos `.mp4` do Cloudinary passam a ser
  reproduzidos com a transformação `vc_h264` (H.264, `avc1`), gerada na
  hora pelo Cloudinary; a URL original continua intacta nos dados e no
  app. O único `<video>` do portal é o da matéria (`app.js`, `viewPost`);
  a página `/videos` só usa cartões (capa via `videoThumb`).
- **Subtítulo duplicado em `/premium` (cosmético)**: "Suba de nível mais
  rápido e navegue sem anúncios." aparecia no topo e novamente abaixo de
  "Escolha seu plano" — a segunda ocorrência foi removida (o `h2` manteve
  o espaçamento).
- **Testes**: novo `tests/portal/video-web.test.mjs` (4 testes) + teste de
  unicidade do subtítulo em `premium.test.mjs`. Portal 284/284, Worker
  174/174. Sem alteração no Worker — nenhum deploy manual necessário.

## Itens pendentes (código) — 09/12/2026

Escolha do Diego ("Segue os itens pendentes", 22:15 -03). Nada do app foi
tocado.

### Job `portal` no CI — FEITO
- `.github/workflows/ci.yml` ganhou o job `portal` com o snippet exato da
  descrição da PR #15 (`node --test tests/portal/*.test.mjs`,
  `TZ=America/Fortaleza`). O job novo só passa a valer após o merge desta PR
  (o `ci.yml` que roda é o da main) — verificar o CI na main depois do merge.

### Bug B1 (clique extra vazio no "Carregar mais") — FEITO (causa maior que a descrita)
- **Sintoma descrito**: com o total em múltiplo exato de 12, a última página
  cheia mantinha o botão e exigia um clique extra vazio.
- **Causa no portal** (`app.js`, `loadMore`): o botão só sumia quando a
  página voltava com menos que `pageSize`. Correção: novo módulo
  `public/portal/js/paging.js` (`nextPage` + `loadMore`) — o portal pede um
  item a mais (peek); sem o item extra, a página era a última e o botão some
  já neste clique. O cursor avança até o último item exibido (o peek volta a
  ser buscado na próxima página). A carga inicial da home (40) e da categoria
  (12) também pede um item a mais, para o botão não aparecer quando o total
  for exatamente o tamanho da página.
- **Causa maior, no Worker**: `queryRecent` (`firestore.js`) descartava a
  opção `before` — nunca montava o filtro `publicadoEm < before`. Verificado
  ao vivo: `/portal-feed.json?tipo=feed&limit=2&before=2026-12-09T17:00:00Z`
  devolvia as 2 notícias mais novas (20:16 e 17:37), e com
  `before=2026-12-01` ainda vinha a mais nova. Ou seja, o "Carregar mais"
  via Worker repetia as notícias do topo (duplicadas), não só o clique vazio.
  Correção: `queryRecent` agora acrescenta `LESS_THAN` no campo da ordenação
  quando recebe `before` válido. O mock dos testes do Worker já aplicava o
  filtro — por isso os testes passavam e o bug não aparecia no CI.
- **Deploy manual do Worker necessário** após o merge (o `before` só passa a
  valer no Worker publicado).
- **Testes**: novo `tests/portal/paging.test.mjs` (5 testes: `nextPage` e o
  comportamento do `loadMore` com DOM mínimo) + 2 testes em
  `test/firestore.test.js` (o `before` vira `LESS_THAN`; sem `before`, nada
  muda). Portal 289/289, Worker 176/176.

### Triagem dos itens diferidos
- **Teto de +1000 XP/escrita em `firestore.rules` — NÃO FEITO (risco)**: o app
  publicado ainda grava XP direto no Firestore em vários caminhos
  (`xp_service.dart`: `totalXp` direto em transação, curtida "MODO ANTIGO
  (sem backend configurado)", resgate de recompensa de missão com
  `FieldValue.increment`; serviços de admin escrevem em `users_xp`). Sem
  confirmar que a build publicada sempre usa o backend, um teto pode quebrar
  o XP dos usuários do app. Só com a build publicada migrada para o backend.
- **XP por tempo online (2 XP/min) no servidor — PRÓXIMA ETAPA**: o app soma
  `totalSecondsOnline`/`minutesActive` no cliente (`xp_service.dart`);
  migrar exige endpoint novo no Worker + heartbeat do portal; o app não pode
  ser alterado.
- **Resgate de recompensa de missão no portal — PRÓXIMA ETAPA**: exige
  endpoint novo no Worker (resgate validado no servidor); o app resgata por
  transação no cliente.
- **Nome estilizado no ranking/comentários — JÁ FEITO**: `styledNameHtml` já
  é usado no pódio, nas linhas e na barra "SUA POSIÇÃO" (`auth-ui.js`) e nos
  comentários (`comments.js`). Nada a fazer.
- **ViewsTab órfã — PENDÊNCIA DO APP**: confirmada sem referências fora do
  próprio arquivo, mas fica em `lib/` — não pode ser removida pelo portal.
- **Fora de escopo (não mexido)**: `widget_test.dart` (app), e-mail do leitor
  em `post_views/viewers` (sem apagar/migrar dados), chave REST legada do
  OneSignal em `build_apk.yml` (decisão de release do Diego).
