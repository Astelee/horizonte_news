// Testes do módulo Premium (Etapa 5 — paridade site↔app).
// Rodar:  TZ=America/Fortaleza node --test tests/portal/premium.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  PREMIUM_PLANS, COMPARISON_ROWS, PLAY_SUBSCRIPTIONS_URL, PREMIUM_CSS,
  premiumTierFromData, formatExpiry, subscriptionStatusLabel,
  subscriptionDateLabel, cancelNotice, subscriptionNotice, activeBannerLine,
  planCardHtml, comparisonTableHtml, planById,
  mountPremiumPage, mountSubscriptionPage, ensurePremiumCss,
} from '../../public/portal/js/premium.js';

const premiumJs = fs.readFileSync(new URL('../../public/portal/js/premium.js', import.meta.url), 'utf8');

const pro = PREMIUM_PLANS[0];
const ultra = PREMIUM_PLANS[1];

// ── Dados dos planos (cópia exata do app) ─────────────────────────────────
test('PREMIUM_PLANS: PRO e ULTRA com preços, gradientes e multiplicadores do app', () => {
  assert.equal(PREMIUM_PLANS.length, 2);
  assert.equal(pro.id, 'pro');
  assert.equal(pro.name, 'PRO');
  assert.equal(pro.subtitle, 'Distintivo Pro');
  assert.equal(pro.fallbackPrice, 'R$ 14,99 / mês');
  assert.equal(pro.productId, 'premium_pro_mensal');
  assert.equal(pro.xpTag, '2x XP');
  assert.equal(pro.xpMultiplier, 2);
  assert.equal(pro.accentColor, '#4C8DFF');
  assert.deepEqual(pro.gradient, ['#4C8DFF', '#2E5FE8']);

  assert.equal(ultra.id, 'ultra');
  assert.equal(ultra.name, 'ULTRA');
  assert.equal(ultra.subtitle, 'Distintivo Ultra');
  assert.equal(ultra.fallbackPrice, 'R$ 39,99 / mês');
  assert.equal(ultra.productId, 'premium_ultra_mensal');
  assert.equal(ultra.xpTag, '8x XP');
  assert.equal(ultra.xpMultiplier, 8);
  assert.equal(ultra.accentColor, '#F2B705');
  assert.deepEqual(ultra.gradient, ['#F2B705', '#E08E00']);
});

test('PREMIUM_PLANS: features exatas do app, com tags e destaque animado do ULTRA', () => {
  assert.deepEqual(pro.features.map((f) => f.label), [
    'Check-in sem anúncio',
    'Sem banner de anúncios',
    'Distintivo Pro',
    'Ganho de 2x XP',
    '6 avatares animados exclusivos',
    'Nome personalizado: cor, efeitos e intensidade',
    'Distintivo exclusivo de assinante',
  ]);
  assert.deepEqual(ultra.features.map((f) => f.label), [
    'Check-in sem anúncio',
    'Sem banner de anúncios',
    'Distintivo Ultra',
    'Ganho de 8x XP',
    '22 avatares animados (16 só do Ultra)',
    'Nome personalizado: cor, efeitos e intensidade',
    'Distintivo exclusivo de assinante',
  ]);
  assert.equal(pro.features[0].tag, 'Recupera na hora');
  assert.equal(pro.features[5].tag, 'Novo');
  assert.equal(ultra.features[0].tag, 'Recupera na hora');
  assert.equal(ultra.features[4].tag, 'Novo');
  assert.equal(ultra.features[4].animated, true);
  assert.equal(pro.features.some((f) => f.animated), false);
  assert.equal(planById('pro'), pro);
  assert.equal(planById('ultra'), ultra);
  assert.equal(planById('none'), null);
});

test('COMPARISON_ROWS: as 6 linhas da _ComparisonTable do app', () => {
  assert.deepEqual(COMPARISON_ROWS, [
    ['Check-in sem anúncio', '✓', '✓'],
    ['Sem banner de anúncios', '✓', '✓'],
    ['Ganho de XP', '2x', '8x'],
    ['Avatares animados', '6', '22'],
    ['Nome personalizado', '✓', '✓'],
    ['Distintivo de assinante', 'Pro', 'Ultra'],
  ]);
});

// ── Tier a partir dos dados ────────────────────────────────────────────────
test('premiumTierFromData: mesma regra do app (inválido → none, expirado → none)', () => {
  assert.equal(premiumTierFromData({ premiumTier: 'pro' }, 1000), 'pro');
  assert.equal(premiumTierFromData({ premiumTier: 'ultra' }, 1000), 'ultra');
  assert.equal(premiumTierFromData({ premiumTier: 'ultra', premiumExpiresAt: 2000 }, 1000), 'ultra');
  assert.equal(premiumTierFromData({ premiumTier: 'ultra', premiumExpiresAt: 500 }, 1000), 'none'); // expirado
  assert.equal(premiumTierFromData({ premiumTier: 'pro', premiumExpiresAt: '1970-01-01T00:00:00.500Z' }, 1000), 'none'); // string expirada
  assert.equal(premiumTierFromData({ premiumTier: 'gold' }, 1000), 'none'); // tier inválido
  assert.equal(premiumTierFromData({ premiumTier: 'none' }, 1000), 'none');
  assert.equal(premiumTierFromData({}, 1000), 'none');
  assert.equal(premiumTierFromData(null, 1000), 'none');
  assert.equal(premiumTierFromData({ premiumTier: 'pro', premiumExpiresAt: new Date(5000) }, 1000), 'pro');
  assert.equal(premiumTierFromData({ premiumTier: 'pro', premiumExpiresAt: { seconds: 5 } }, 1000), 'pro');
});

// ── Formatação ─────────────────────────────────────────────────────────────
test('formatExpiry: DD/MM/AAAA no fuso de Fortaleza', () => {
  assert.equal(formatExpiry('2027-01-15T12:00:00Z'), '15/01/2027');
  assert.equal(formatExpiry('2026-12-31T23:30:00Z'), '31/12/2026');
  assert.equal(formatExpiry(new Date('2027-03-05T10:00:00Z')), '05/03/2027');
  assert.equal(formatExpiry(null), '');
  assert.equal(formatExpiry(''), '');
  assert.equal(formatExpiry('não-é-data'), '');
});

// ── Estado e avisos ────────────────────────────────────────────────────────
test('subscriptionStatusLabel: um rótulo por estado', () => {
  assert.equal(subscriptionStatusLabel({ benefitsActive: true }), 'Ativa');
  assert.equal(subscriptionStatusLabel({ benefitsActive: true, cancelScheduled: true }), 'Cancelada — benefícios até o fim do período');
  assert.equal(subscriptionStatusLabel({ benefitsActive: true, inGracePeriod: true }), 'Em carência');
  assert.equal(subscriptionStatusLabel({ benefitsActive: false, onHold: true }), 'Em espera');
  assert.equal(subscriptionStatusLabel({ benefitsActive: false }), 'Inativa');
  assert.equal(subscriptionStatusLabel(null), 'Inativa');
  // Precedência do app: espera > carência > cancelado > ativo.
  assert.equal(subscriptionStatusLabel({ benefitsActive: true, onHold: true, inGracePeriod: true, cancelScheduled: true }), 'Em espera');
  assert.equal(subscriptionStatusLabel({ benefitsActive: true, inGracePeriod: true, cancelScheduled: true }), 'Em carência');
});

test('subscriptionDateLabel: rótulo da data por estado (igual ao app)', () => {
  assert.equal(subscriptionDateLabel({ benefitsActive: true, autoRenewing: true }), 'Próxima renovação');
  assert.equal(subscriptionDateLabel({ benefitsActive: true, autoRenewing: false }), 'Vence em');
  assert.equal(subscriptionDateLabel({ cancelScheduled: true }), 'Benefícios até');
  assert.equal(subscriptionDateLabel({ inGracePeriod: true }), 'Regularizar até');
  assert.equal(subscriptionDateLabel({ onHold: true }), 'Venceu em');
  assert.equal(subscriptionDateLabel({ benefitsActive: false }), 'Encerrou em');
});

test('cancelNotice: texto do app com a data de fim dos benefícios', () => {
  assert.equal(
    cancelNotice({ cancelScheduled: true, expiresAt: '2027-01-15T12:00:00Z' }),
    'Você cancelou a renovação. Seus benefícios continuam até 15/01/2027. Depois dessa data, PRO e ULTRA ficam liberados para uma nova contratação.',
  );
  assert.equal(cancelNotice({ benefitsActive: true }), null);
  assert.equal(cancelNotice({ cancelScheduled: true }), null); // sem data
  assert.equal(cancelNotice(null), null);
});

test('subscriptionNotice: carência e espera usam os textos do app', () => {
  assert.match(subscriptionNotice({ onHold: true }), /Atualize a forma de pagamento na Google Play/);
  assert.match(subscriptionNotice({ inGracePeriod: true }), /período de carência/);
  assert.equal(subscriptionNotice({ cancelScheduled: true, expiresAt: '2027-01-15T12:00:00Z' }), cancelNotice({ cancelScheduled: true, expiresAt: '2027-01-15T12:00:00Z' }));
  assert.equal(subscriptionNotice({ benefitsActive: true }), null);
});

test('activeBannerLine: linha do banner por estado (igual a _ActiveBanner)', () => {
  assert.equal(activeBannerLine({ onHold: true }), 'Pagamento pendente. Regularize na Google Play.');
  assert.equal(activeBannerLine({ cancelScheduled: true, expiresAt: '2027-01-15T12:00:00Z' }), 'Cancelado: benefícios até 15/01/2027.');
  assert.equal(activeBannerLine({ autoRenewing: true, expiresAt: '2027-01-15T12:00:00Z' }), 'Ativo — renova em 15/01/2027.');
  assert.equal(activeBannerLine({ autoRenewing: false, expiresAt: '2027-01-15T12:00:00Z' }), 'Ativo — vence em 15/01/2027.');
  assert.equal(activeBannerLine(null), 'Seu plano está em vigor.');
});

// ── HTML dos planos ────────────────────────────────────────────────────────
test('planCardHtml: cartão com nome, preço da loja, features e CTA para o app', () => {
  const html = planCardHtml(pro);
  assert.match(html, /class="premium__card"/);
  assert.match(html, />PRO</);
  assert.match(html, /Distintivo Pro/);
  assert.match(html, /R\$ 14,99 \/ mês/);
  assert.match(html, /Preço da Google Play/);
  assert.match(html, /6 avatares animados exclusivos/);
  assert.match(html, /Recupera na hora/);
  assert.match(html, /Assinar PRO pelo aplicativo/);
  assert.match(html, /play\.google\.com\/store\/apps\/details\?id=com\.astelee\.horizonte_news/);
  assert.match(html, /--premium-accent:#4C8DFF/);
  assert.match(html, /linear-gradient\(135deg, #4C8DFF, #2E5FE8\)/);
  assert.equal(html.includes('Gerenciar assinatura'), false);
  assert.match(planCardHtml(ultra), /22 avatares animados \(16 só do Ultra\)/);
  assert.match(planCardHtml(ultra), /premium__feature--animated/);
});

test('planCardHtml: plano atual mostra "PLANO ATUAL" e gerenciar na Play', () => {
  const html = planCardHtml('ultra', { current: true });
  assert.match(html, /PLANO ATUAL/);
  assert.match(html, /premium__card--current/);
  assert.match(html, /Gerenciar assinatura/);
  assert.ok(html.includes(PLAY_SUBSCRIPTIONS_URL));
  assert.equal(PLAY_SUBSCRIPTIONS_URL, 'https://play.google.com/store/account/subscriptions');
  assert.equal(planCardHtml('inexistente'), '');
});

test('comparisonTableHtml: tabela com os 6 benefícios e os valores por plano', () => {
  const html = comparisonTableHtml();
  assert.match(html, /class="premium__compare"/);
  assert.match(html, /Compare os planos/);
  for (const [label, p, u] of COMPARISON_ROWS) {
    assert.ok(html.includes(label), `falta ${label}`);
    assert.ok(html.includes(`>${p}<`) || html.includes(`>${p}</`), `falta valor PRO ${p} de ${label}`);
    assert.ok(html.includes(`>${u}<`) || html.includes(`>${u}</`), `falta valor ULTRA ${u} de ${label}`);
  }
  assert.match(html, /<th[^>]*>PRO<\/th>/);
  assert.match(html, /<th[^>]*>ULTRA<\/th>/);
});

// ── CSS ────────────────────────────────────────────────────────────────────
test('PREMIUM_CSS: seletores principais do módulo', () => {
  for (const sel of ['.premium__card', '.premium__card--current', '.premium__banner',
    '.premium__features', '.premium__feature', '.premium__feature--animated',
    '.premium__price', '.premium__pill', '.premium__btn', '.premium__compare',
    '.premium__table', '.premium__footer', '.premium__subcard', '.premium__status',
    '.premium__row', '.premium__notice', '.premium__action', '.premium__empty',
    '.premium__cta', '.premium__chip', '.premium__tag']) {
    assert.ok(PREMIUM_CSS.includes(sel), `falta ${sel}`);
  }
  assert.ok(PREMIUM_CSS.includes('@keyframes premium-glow'), 'falta a animação do destaque ULTRA');
});

// ── Fiação do módulo ───────────────────────────────────────────────────────
test('premium.js: monta as duas páginas, injeta o CSS e não vende no portal', () => {
  assert.equal(typeof mountPremiumPage, 'function');
  assert.equal(typeof mountSubscriptionPage, 'function');
  assert.equal(typeof ensurePremiumCss, 'function');
  assert.match(premiumJs, /style\.id = 'premium-css'/);
  assert.match(premiumJs, /postWorker\('\/v1\/billing\/status'/);
  assert.match(premiumJs, /from '\.\/name-style\.js'/); // reutiliza isPremiumActive
  assert.match(premiumJs, /from '\.\/xp\.js'/); // postWorker
  assert.match(premiumJs, /from '\.\/config\.js'/); // CONFIG.playStoreUrl
  assert.match(premiumJs, /Você não tem uma assinatura ativa/);
  assert.match(premiumJs, /não foi possível confirmar na loja/i);
  assert.match(premiumJs, /A assinatura é feita e gerenciada no aplicativo Horizonte News \(Google Play\)/);
  assert.match(premiumJs, /\/termos/);
  assert.match(premiumJs, /\/privacidade/);
  assert.match(premiumJs, /\/minha-assinatura/);
  // O portal não compra nem cancela: nenhum fluxo de compra web.
  assert.equal(premiumJs.includes('in_app_purchase'), false);
  assert.equal(premiumJs.includes('buyPlan'), false);
  assert.equal(premiumJs.includes('/v1/billing/purchase'), false);
  assert.equal(premiumJs.includes('/v1/billing/cancel'), false);
});

// Correção pós-verificação final: o subtítulo do cabeçalho aparecia duas
// vezes na página (topo e abaixo de "Escolha seu plano") — só uma ocorrência.
test('mountPremiumPage: subtítulo "Suba de nível mais rápido..." aparece uma única vez no fonte', () => {
  const occurrences = premiumJs.split('Suba de nível mais rápido e navegue sem anúncios.').length - 1;
  assert.equal(occurrences, 1);
});
