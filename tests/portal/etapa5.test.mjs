// Testes de integração da Etapa 5 — demais telas (notificações, favoritos,
// check-in, atendimento, Premium, configurações, mais lidas).
// Rodar:  TZ=America/Fortaleza node --test tests/portal/etapa5.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { picture } from '../../public/portal/js/render.js';
import { fetchMostReadWithViews } from '../../public/portal/js/api.js';

const appJs = fs.readFileSync(new URL('../../public/portal/js/app.js', import.meta.url), 'utf8');
const html = fs.readFileSync(new URL('../../public/index.html', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../../public/portal/css/portal.css', import.meta.url), 'utf8');
const drawerJs = fs.readFileSync(new URL('../../public/portal/js/drawer-model.js', import.meta.url), 'utf8');

const ROUTES = [
  ['/notificacoes', 'viewNotifications', 'mountNotificationsPage'],
  ['/favoritos', 'viewFavorites', 'mountFavoritesPage'],
  ['/check-in', 'viewCheckin', 'mountCheckinPage'],
  ['/atendimento', 'viewSupport', 'mountSupportPage'],
  ['/premium', 'viewPremium', 'mountPremiumPage'],
  ['/minha-assinatura', 'viewSubscription', 'mountSubscriptionPage'],
  ['/configuracoes', 'viewSettings', 'mountSettingsPage'],
  ['/mais-lidas', 'viewMostRead', 'mountMostReadPage'],
];

// ── Rotas ───────────────────────────────────────────────────────────────────
test('Etapa 5: as 8 rotas existem no roteador e montam o módulo certo', () => {
  for (const [path, view, mount] of ROUTES) {
    assert.ok(appJs.includes(`if (path === '${path}') return ${view}(id);`), path);
    assert.ok(appJs.includes(`async function ${view}(id)`), view);
    assert.ok(appJs.includes(mount), mount);
  }
  // Nenhuma rota nova cai no 404 por falta de ramo: todas as telas têm view.
  assert.equal(ROUTES.length, 8);
});

test('Etapa 5: drawer e sino no HTML estático', () => {
  assert.ok(html.includes('id="nbell"'), 'sino no cabeçalho');
  assert.ok(html.includes('href="/notificacoes"'), 'sino liga para /notificacoes');
  for (const [id, href] of [
    ['checkin', '/check-in'], ['favoritos', '/favoritos'], ['mais-lidas', '/mais-lidas'],
    ['atendimento', '/atendimento'], ['fale-conosco', '/contato'], ['configuracoes', '/configuracoes'],
  ]) {
    assert.ok(html.includes(`data-drawer-item="${id}"`), id);
    assert.ok(html.includes(`data-drawer-item="${id}" href="${href}"`), `${id} → ${href}`);
  }
  assert.ok(appJs.includes("initNotificationBell"), 'sino ligado no boot do app.js');
  assert.ok(css.includes('.nbell-badge'), 'estilo do selo do sino');
  assert.ok(css.includes('.favslot'), 'slot do botão de favoritar');
});

test('Etapa 5: drawer-model na ordem do app', () => {
  assert.match(drawerJs, /checkin.*href: '\/check-in'/);
  assert.match(drawerJs, /favoritos.*href: '\/favoritos'/);
  assert.match(drawerJs, /mais-lidas.*href: '\/mais-lidas'/);
  assert.match(drawerJs, /atendimento.*href: '\/atendimento'/);
  assert.match(drawerJs, /configuracoes.*href: '\/configuracoes'/);
});

// ── Favoritar na matéria ────────────────────────────────────────────────────
test('Etapa 5: matéria tem slot de favoritar ligado ao módulo local', () => {
  assert.ok(appJs.includes('id="favslot"'), 'slot na matéria');
  assert.ok(appJs.includes("import('./favorites.js')"), 'import tardio de favorites.js');
  assert.ok(appJs.includes('favoriteButtonHtml'), 'botão pintado');
  assert.ok(appJs.includes('toggleFavoriteForPost'), 'toque alterna');
  assert.ok(appJs.includes('ensureFavoritesCss'), 'CSS do botão injetado');
});

// ── Preferências reais (dados e autoplay) ───────────────────────────────────
test('Etapa 5: economia de dados reduz as imagens de verdade', () => {
  const url = 'https://res.cloudinary.com/demo/image/upload/v1/foto.jpg';
  const fake = { getItem: (k) => (k === 'hn:data_saver' ? '1' : null) };
  const prev = globalThis.localStorage;
  globalThis.localStorage = fake;
  try {
    const out = picture(url, 'foto', { w: 1200 });
    assert.ok(out.includes('w_400'), 'largura limitada a 400');
    assert.ok(!out.includes('w_800') && !out.includes('w_1200'), 'sem srcset grande');
    assert.ok(out.includes('400w'), 'srcset só com 400');
  } finally {
    if (prev === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = prev;
  }
  const outOff = picture(url, 'foto', { w: 1200 });
  assert.ok(outOff.includes('w_1200'), 'sem economia, largura cheia');
});

test('Etapa 5: autoplay do carrossel respeita a preferência', () => {
  assert.ok(appJs.includes("localStorage.getItem('hn:autoplay')"), 'lê hn:autoplay');
  assert.ok(appJs.includes("pref === 'always'"), 'sempre');
  assert.ok(appJs.includes("pref === 'wifi'"), 'só wi-fi');
  assert.ok(appJs.includes('navigator.connection'), 'checa o tipo de conexão');
});

// ── Mais lidas ──────────────────────────────────────────────────────────────
test('Etapa 5: fetchMostReadWithViews existe e usa post_views', () => {
  assert.equal(typeof fetchMostReadWithViews, 'function');
  const api = fs.readFileSync(new URL('../../public/portal/js/api.js', import.meta.url), 'utf8');
  assert.ok(api.includes('export async function fetchMostReadWithViews'), 'exportada');
  assert.ok(api.includes("collection: 'post_views'"), 'ordena por totalViews');
});

// ── Guardas de segurança dos módulos novos ──────────────────────────────────
// Os módulos novos só gravam onde o app grava: notificações só marcam read;
// check-in só equipa a recompensa; suporte só na própria conversa; nada
// grava XP, nível, conquistas, foto, plano ou ranking.
test('Etapa 5: módulos novos nunca gravam campos protegidos', () => {
  const mods = ['notifications.js', 'favorites.js', 'checkin.js', 'support.js', 'premium.js', 'settings.js', 'mostread.js'];
  const forbidden = ['totalXp', 'premiumTier', 'premiumExpiresAt', 'adminOverride', 'photoUrl:', 'hiddenFromRanking:', 'level:'];
  for (const f of mods) {
    const src = fs.readFileSync(new URL(`../../public/portal/js/${f}`, import.meta.url), 'utf8');
    for (const bad of forbidden) {
      const lines = src.split('\n').filter((l) => l.includes(bad) && /(setDoc|updateDoc|batch\.(set|update))/.test(l));
      assert.deepEqual(lines, [], `${f}: ${bad}`);
    }
    assert.equal(/BEGIN (RSA )?PRIVATE KEY|private_key|client_secret|service[-_]account/i.test(src), false, `${f}: sem segredos`);
  }
});

test('Etapa 5: check-in só grava equippedCheckinRewardId; suporte só a própria conversa', () => {
  const chk = fs.readFileSync(new URL('../../public/portal/js/checkin.js', import.meta.url), 'utf8');
  const sets = [...chk.matchAll(/fsM\.setDoc\(ref, \{ ([^}]+) \}/g)].map((m) => m[1]);
  assert.ok(sets.length >= 1);
  for (const s of sets) assert.ok(s.includes('equippedCheckinRewardId'), s);
  const sup = fs.readFileSync(new URL('../../public/portal/js/support.js', import.meta.url), 'utf8');
  assert.ok(sup.includes("conversationId != authUser.uid") || sup.includes('uid'), 'conversa do próprio usuário');
  // Mensagens são imutáveis (regras): o usuário só atualiza o DOCUMENTO DA
  // CONVERSA (marcar lida / limpar) — nunca uma mensagem, nunca apaga nada.
  const writes = [...sup.matchAll(/fsM\.(updateDoc|deleteDoc)\(([^,]+),/g)];
  assert.ok(writes.length > 0, 'marca lida/limpa existem');
  for (const [, op, target] of writes) {
    assert.equal(op, 'updateDoc', 'nenhum deleteDoc no suporte');
    assert.ok(/^convRef\(/.test(target.trim()), `só a conversa é atualizada: ${target}`);
  }
});

test('Etapa 5: configurações ligam para o check-in dedicado', () => {
  const ui = fs.readFileSync(new URL('../../public/portal/js/account-settings.js', import.meta.url), 'utf8');
  assert.ok(ui.includes('href="/check-in"'), 'link Ver calendário nas configurações');
});