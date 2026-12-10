// Premium (PRO / ULTRA) no portal — espelha premium_screen.dart,
// my_subscription_screen.dart e premium_config.dart do app.
//
// O Premium é comprado e gerenciado NO APP, via Google Play Billing.
// O portal NÃO vende nem cancela: só mostra os planos (com o preço da
// loja, como no app: "sempre o cadastrado no Google Play") e o estado
// da assinatura, e aponta para a Google Play para assinar/gerenciar.
// Nada aqui cria fluxo de compra web.
import { esc } from './render.js';
import { CONFIG } from './config.js';
import * as F from './firebase.js';
import { postWorker } from './xp.js';
import { isPremiumActive, premiumExpiresAtMs } from './name-style.js';

// ── Constantes ────────────────────────────────────────────────────────────
// Gerenciar/cancelar é na Google Play (mesma página que o app abre).
export const PLAY_SUBSCRIPTIONS_URL = 'https://play.google.com/store/account/subscriptions';

// ── Planos (cópia exata de _plans em premium_screen.dart) ────────────────
export const PREMIUM_PLANS = [
  {
    id: 'pro',
    productId: 'premium_pro_mensal',
    name: 'PRO',
    subtitle: 'Distintivo Pro',
    fallbackPrice: 'R$ 14,99 / mês',
    xpTag: '2x XP',
    xpMultiplier: 2,
    accentColor: '#4C8DFF',
    gradient: ['#4C8DFF', '#2E5FE8'],
    features: [
      { label: 'Check-in sem anúncio', tag: 'Recupera na hora' },
      { label: 'Sem banner de anúncios' },
      { label: 'Distintivo Pro' },
      { label: 'Ganho de 2x XP' },
      { label: '6 avatares animados exclusivos' },
      { label: 'Nome personalizado: cor, efeitos e intensidade', tag: 'Novo' },
      { label: 'Distintivo exclusivo de assinante' },
    ],
  },
  {
    id: 'ultra',
    productId: 'premium_ultra_mensal',
    name: 'ULTRA',
    subtitle: 'Distintivo Ultra',
    fallbackPrice: 'R$ 39,99 / mês',
    xpTag: '8x XP',
    xpMultiplier: 8,
    accentColor: '#F2B705',
    gradient: ['#F2B705', '#E08E00'],
    features: [
      { label: 'Check-in sem anúncio', tag: 'Recupera na hora' },
      { label: 'Sem banner de anúncios' },
      { label: 'Distintivo Ultra' },
      { label: 'Ganho de 8x XP' },
      { label: '22 avatares animados (16 só do Ultra)', tag: 'Novo', animated: true },
      { label: 'Nome personalizado: cor, efeitos e intensidade', tag: 'Novo' },
      { label: 'Distintivo exclusivo de assinante' },
    ],
  },
];

export const planById = (id) => PREMIUM_PLANS.find((p) => p.id === id) || null;

// ── Tabela comparativa (cópia exata de _ComparisonTable._rows) ───────────
// Cada linha: [rótulo, valor PRO, valor ULTRA].
export const COMPARISON_ROWS = [
  ['Check-in sem anúncio', '✓', '✓'],
  ['Sem banner de anúncios', '✓', '✓'],
  ['Ganho de XP', '2x', '8x'],
  ['Avatares animados', '6', '22'],
  ['Nome personalizado', '✓', '✓'],
  ['Distintivo de assinante', 'Pro', 'Ultra'],
];

// ── Tier a partir dos dados de users_xp/{uid} ────────────────────────────
// Igual a premiumTierFromData do app (premium_config.dart): tier inválido
// → 'none'; expirado → 'none'. premiumExpiresAt aceita os mesmos formatos
// de premiumExpiresAtMs (Timestamp, Date, número, string, {seconds}).
export function premiumTierFromData(data, now = Date.now()) {
  const tier = data?.premiumTier;
  if (tier !== 'pro' && tier !== 'ultra') return 'none';
  const exp = premiumExpiresAtMs(data);
  if (exp != null && now > exp) return 'none';
  return tier;
}

// ── Formatação ────────────────────────────────────────────────────────────
// DD/MM/AAAA, no fuso de Fortaleza (igual a formatDatePt do app).
export function formatExpiry(iso) {
  if (!iso) return '';
  const d = iso instanceof Date ? iso : new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'America/Fortaleza',
  }).format(d);
}

// ── Estado da assinatura (espelha _statusLabel de my_subscription_screen) ─
export function subscriptionStatusLabel(sub) {
  if (!sub) return 'Inativa';
  if (sub.onHold) return 'Em espera';
  if (sub.inGracePeriod) return 'Em carência';
  if (sub.cancelScheduled) return 'Cancelada — benefícios até o fim do período';
  if (sub.benefitsActive) return 'Ativa';
  return 'Inativa';
}

// Rótulo da linha de data (espelha _dateLabel de my_subscription_screen).
export function subscriptionDateLabel(sub) {
  if (!sub) return 'Vence em';
  if (sub.onHold) return 'Venceu em';
  if (sub.inGracePeriod) return 'Regularizar até';
  if (sub.cancelScheduled) return 'Benefícios até';
  if (!sub.benefitsActive) return 'Encerrou em';
  return sub.autoRenewing ? 'Próxima renovação' : 'Vence em';
}

// ── Avisos (espelham _notice de my_subscription_screen) ──────────────────
export function cancelNotice(sub) {
  if (!sub?.cancelScheduled || !sub.expiresAt) return null;
  return `Você cancelou a renovação. Seus benefícios continuam até ${formatExpiry(sub.expiresAt)}. Depois dessa data, PRO e ULTRA ficam liberados para uma nova contratação.`;
}

export function subscriptionNotice(sub) {
  if (!sub) return null;
  if (sub.onHold) {
    return 'Não conseguimos cobrar sua assinatura. Atualize a forma de pagamento na Google Play para recuperar o acesso. Enquanto ela existir, não é possível contratar outro plano.';
  }
  if (sub.inGracePeriod) {
    return 'A cobrança falhou, mas você continua com os benefícios durante o período de carência. Regularize o pagamento na Google Play.';
  }
  return cancelNotice(sub);
}

// Linha do banner "assinatura em vigor" (espelha _ActiveBanner).
export function activeBannerLine(sub) {
  if (!sub) return 'Seu plano está em vigor.';
  if (sub.onHold) return 'Pagamento pendente. Regularize na Google Play.';
  if (sub.cancelScheduled && sub.expiresAt) return `Cancelado: benefícios até ${formatExpiry(sub.expiresAt)}.`;
  if (sub.expiresAt) return `Ativo — ${sub.autoRenewing ? 'renova' : 'vence'} em ${formatExpiry(sub.expiresAt)}.`;
  return 'Seu plano está em vigor.';
}

// ── HTML ──────────────────────────────────────────────────────────────────
export function planCardHtml(plan, { current = false } = {}) {
  const p = typeof plan === 'string' ? planById(plan) : plan;
  if (!p) return '';
  const grad = `linear-gradient(135deg, ${p.gradient[0]}, ${p.gradient[1]})`;
  const isUltra = p.id === 'ultra';
  const features = p.features.map((f) => `<li class="premium__feature${f.animated ? ' premium__feature--animated' : ''}">
      <span class="premium__feature-check" aria-hidden="true">✓</span>
      <span class="premium__feature-label">${esc(f.label)}</span>
      ${f.tag ? `<span class="premium__tag">${esc(f.tag)}</span>` : ''}
    </li>`).join('');
  return `<article class="premium__card${current ? ' premium__card--current' : ''}" style="--premium-accent:${p.accentColor};--premium-grad:${grad}">
    <div class="premium__card-head">
      <span class="premium__icon" style="background:${grad};color:${isUltra ? 'rgba(0,0,0,.85)' : '#fff'}" aria-hidden="true">${isUltra ? '♛' : '⚡'}</span>
      <span class="premium__card-titles">
        <span class="premium__name">${esc(p.name)}</span>
        <span class="premium__subtitle">${esc(p.subtitle)}</span>
      </span>
      <span class="premium__pill">${current ? 'PLANO ATUAL' : esc(p.xpTag)}</span>
    </div>
    <p class="premium__price">${esc(p.fallbackPrice)}</p>
    <p class="premium__price-note">Preço da Google Play — o valor cobrado é sempre o cadastrado na loja.</p>
    <ul class="premium__features">${features}</ul>
    ${current
      ? `<a class="premium__btn premium__btn--manage" href="${PLAY_SUBSCRIPTIONS_URL}" target="_blank" rel="noopener">Gerenciar assinatura</a>`
      : `<a class="premium__btn" style="background:${grad};color:${isUltra ? 'rgba(0,0,0,.85)' : '#fff'}" href="${esc(CONFIG.playStoreUrl)}" target="_blank" rel="noopener">Assinar ${esc(p.name)} pelo aplicativo</a>`}
  </article>`;
}

export function comparisonTableHtml() {
  const rows = COMPARISON_ROWS.map(([label, pro, ultra]) => `<tr>
      <th scope="row">${esc(label)}</th>
      <td class="premium__cmp-pro">${esc(pro)}</td>
      <td class="premium__cmp-ultra">${esc(ultra)}</td>
    </tr>`).join('');
  return `<section class="premium__compare" aria-label="Compare os planos">
    <h2 class="premium__compare-title">Compare os planos</h2>
    <table class="premium__table">
      <thead><tr><th scope="col"><span class="sr-only">Benefício</span></th>
        <th scope="col" class="premium__cmp-pro">PRO</th>
        <th scope="col" class="premium__cmp-ultra">ULTRA</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
  </section>`;
}

const premiumFooterHtml = `<footer class="premium__footer">
  <div class="premium__infobar">
    <span class="premium__info-item">🔒 Pagamento seguro pela Play Store</span>
    <span class="premium__info-item">✓ Cancele a qualquer momento</span>
  </div>
  <p class="premium__note">A assinatura é feita e gerenciada no aplicativo Horizonte News (Google Play).</p>
  <p class="premium__links"><a href="/termos" data-link>Termos de Uso</a><a href="/privacidade" data-link>Política de Privacidade</a></p>
</footer>`;

// ── CSS ───────────────────────────────────────────────────────────────────
export const PREMIUM_CSS = `
.premium__head{margin:6px 0 18px}
.premium__title{font-size:26px;font-weight:900;color:#fff;margin:0 0 4px}
.premium__sub{color:rgba(255,255,255,.6);font-size:14px;margin:0}
.premium__banner{display:flex;align-items:center;gap:14px;padding:16px;border-radius:18px;background:color-mix(in srgb,var(--premium-accent,#F2B705) 10%,transparent);border:1px solid color-mix(in srgb,var(--premium-accent,#F2B705) 50%,transparent);margin-bottom:18px;text-decoration:none}
.premium__banner-icon{font-size:22px;color:var(--premium-accent,#F2B705)}
.premium__banner-body{flex:1;min-width:0}
.premium__banner-title{color:#fff;font-weight:900;font-size:15.5px}
.premium__banner-line{color:rgba(255,255,255,.7);font-size:12.5px;margin-top:3px}
.premium__banner-link{color:var(--premium-accent,#F2B705);font-size:12px;font-weight:800;white-space:nowrap}
.premium__chip{display:inline-block;padding:8px 12px;border-radius:10px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.1);color:rgba(255,255,255,.75);font-size:12.5px;font-weight:600;margin-bottom:18px}
.premium__grid{display:grid;grid-template-columns:1fr;gap:16px;margin-bottom:20px}
@media(min-width:640px){.premium__grid{grid-template-columns:1fr 1fr}}
.premium__card{border-radius:22px;border:1.2px solid color-mix(in srgb,var(--premium-accent) 45%,transparent);background:linear-gradient(135deg,color-mix(in srgb,var(--premium-accent) 12%,transparent),#0a0a0a);padding:18px;box-shadow:0 8px 24px color-mix(in srgb,var(--premium-accent) 10%,transparent)}
.premium__card--current{border-width:1.6px;border-color:color-mix(in srgb,var(--premium-accent) 90%,transparent)}
.premium__card-head{display:flex;align-items:center;gap:12px}
.premium__icon{width:46px;height:46px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:20px;flex:none}
.premium__card-titles{display:flex;flex-direction:column;flex:1;min-width:0}
.premium__name{color:#fff;font-size:21px;font-weight:900;letter-spacing:.5px}
.premium__subtitle{color:rgba(255,255,255,.55);font-size:12.5px;font-weight:600}
.premium__pill{padding:6px 11px;border-radius:20px;background:color-mix(in srgb,var(--premium-accent) 15%,transparent);border:1px solid color-mix(in srgb,var(--premium-accent) 55%,transparent);color:var(--premium-accent);font-weight:800;font-size:11.5px;white-space:nowrap}
.premium__price{color:#fff;font-size:25px;font-weight:900;margin:16px 0 2px}
.premium__price-note{color:rgba(255,255,255,.45);font-size:12px;margin:0 0 12px}
.premium__features{list-style:none;margin:0 0 14px;padding:12px 0 0;border-top:1px solid rgba(255,255,255,.08)}
.premium__feature{display:flex;align-items:center;gap:12px;padding:7px 0}
.premium__feature-check{width:32px;height:32px;flex:none;display:flex;align-items:center;justify-content:center;border-radius:9px;background:color-mix(in srgb,var(--premium-accent) 12%,transparent);border:1px solid color-mix(in srgb,var(--premium-accent) 30%,transparent);color:var(--premium-accent);font-size:14px;font-weight:900}
.premium__feature--animated .premium__feature-check{animation:premium-glow 1.4s ease-in-out infinite alternate}
.premium__feature-label{flex:1;color:#fff;font-size:14.5px;font-weight:600}
.premium__tag{padding:4px 9px;border-radius:8px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);color:rgba(255,255,255,.7);font-size:11.5px;font-weight:600}
.premium__btn{display:flex;align-items:center;justify-content:center;min-height:52px;border-radius:14px;font-weight:800;font-size:15.5px;text-decoration:none}
.premium__btn--manage{background:rgba(255,255,255,.06);border:1px solid color-mix(in srgb,var(--premium-accent) 60%,transparent);color:var(--premium-accent)}
.premium__compare{background:#0a0a0a;border:1px solid rgba(255,255,255,.08);border-radius:18px;padding:14px;margin-bottom:20px}
.premium__compare-title{color:#fff;font-weight:800;font-size:14px;margin:0 0 6px}
.premium__table{width:100%;border-collapse:collapse}
.premium__table th,.premium__table td{padding:11px 4px;border-top:1px solid rgba(255,255,255,.06);font-size:12.5px}
.premium__table th[scope="row"]{text-align:left;color:rgba(255,255,255,.75);font-weight:400}
.premium__table td{text-align:center;font-weight:700;color:#fff}
.premium__table thead th{border-top:0}
.premium__cmp-pro{color:#4C8DFF}
.premium__cmp-ultra{color:#F2B705}
.premium__footer{margin-top:8px;text-align:center}
.premium__infobar{display:flex;flex-wrap:wrap;justify-content:center;gap:20px;margin-bottom:18px}
.premium__info-item{color:rgba(255,255,255,.5);font-size:12.5px;font-weight:600}
.premium__note{color:rgba(255,255,255,.6);font-size:13px;margin:0 0 14px}
.premium__links{display:flex;justify-content:center;gap:16px}
.premium__links a{color:#ffa94d;font-size:13px;text-decoration:underline}
.premium__cta{display:block;width:100%;min-height:52px;border-radius:14px;background:linear-gradient(135deg,#ff7a1a,#ff4d00);color:#fff;font-weight:800;font-size:15.5px;text-align:center;line-height:52px;text-decoration:none;margin-bottom:20px}
.premium__subcard{border-radius:22px;border:1.3px solid color-mix(in srgb,var(--premium-accent,#F2B705) 55%,transparent);background:linear-gradient(135deg,color-mix(in srgb,var(--premium-accent,#F2B705) 18%,transparent),#0a0a0a);padding:18px;margin-bottom:16px}
.premium__subcard-head{display:flex;align-items:center;gap:14px}
.premium__subcard-icon{width:48px;height:48px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:20px;flex:none}
.premium__subcard-plan{color:#fff;font-size:20px;font-weight:900}
.premium__subcard-sub{color:var(--premium-accent,#F2B705);font-size:12px;font-weight:700;margin-top:2px}
.premium__status{display:inline-block;padding:8px 12px;border-radius:10px;background:color-mix(in srgb,var(--premium-accent,#F2B705) 12%,transparent);color:var(--premium-accent,#F2B705);font-size:13px;font-weight:800;margin:16px 0 4px}
.premium__rows{margin-top:8px}
.premium__row{display:flex;justify-content:space-between;gap:12px;padding:6px 0}
.premium__row-label{color:rgba(255,255,255,.55);font-size:13.5px}
.premium__row-value{color:#fff;font-size:13.5px;font-weight:700;text-align:right}
.premium__notice{display:flex;gap:10px;padding:14px;border-radius:14px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.1);color:rgba(255,255,255,.75);font-size:13px;line-height:1.4;margin-bottom:16px}
.premium__notice--warn{border-color:rgba(255,180,0,.45);background:rgba(255,180,0,.08)}
.premium__action{display:flex;align-items:center;justify-content:center;gap:10px;width:100%;min-height:50px;border-radius:14px;background:color-mix(in srgb,var(--premium-accent,#F2B705) 12%,transparent);border:1px solid color-mix(in srgb,var(--premium-accent,#F2B705) 50%,transparent);color:var(--premium-accent,#F2B705);font-weight:800;font-size:14.5px;text-decoration:none;margin-bottom:16px}
.premium__empty{padding:20px;border-radius:20px;background:#0a0a0a;border:1px solid rgba(255,255,255,.08);text-align:center;margin-bottom:16px}
.premium__empty-icon{font-size:26px;color:rgba(255,255,255,.4)}
.premium__empty-title{color:#fff;font-weight:800;font-size:15px;margin:12px 0 0}
.premium__hint{color:rgba(255,255,255,.45);font-size:12px;line-height:1.4;text-align:center;margin:0}
.premium__error{color:rgba(255,255,255,.7);font-size:13px;text-align:center}
@keyframes premium-glow{from{box-shadow:0 0 0 rgba(242,183,5,0)}to{box-shadow:0 0 10px rgba(242,183,5,.35)}}
`;

let cssInjected = false;
export function ensurePremiumCss() {
  if (cssInjected || typeof document === 'undefined') return;
  if (document.getElementById('premium-css')) { cssInjected = true; return; }
  const style = document.createElement('style');
  style.id = 'premium-css';
  style.textContent = PREMIUM_CSS;
  document.head.appendChild(style);
  cssInjected = true;
}

// ── Páginas ───────────────────────────────────────────────────────────────
// host segue o padrão das telas de conta: { $app, setMeta, navigate,
// cleanup, current }. As duas montagens devolvem a função de cleanup.
function makeCleanup(host) {
  const cleanups = [];
  const cleanup = () => { cleanups.splice(0).forEach((f) => { try { f(); } catch { /* ignore */ } }); };
  host.cleanup.push(cleanup);
  return { cleanups, cleanup };
}

/** Página /premium — pública. Assinante ativo vê o banner em vez do convite. */
export async function mountPremiumPage(host) {
  const { $app, current } = host;
  ensurePremiumCss();
  const { cleanup } = makeCleanup(host);
  try { host.setMeta({ title: 'Premium', description: 'Planos PRO e ULTRA do Horizonte News: mais XP, sem anúncios e distintivo de assinante.', path: '/premium' }); } catch { /* ignore */ }

  let user = null;
  try { user = await F.currentUser(); } catch { /* segue como visitante */ }
  let xp = null;
  if (user) {
    try { xp = await F.getXpProfile(user.uid); } catch { /* segue sem perfil */ }
  }
  if (!current()) return cleanup;

  const tier = xp ? premiumTierFromData(xp) : 'none';
  let status = null;
  if (user && tier !== 'none') {
    // Detalhes da loja (cancelamento, carência, espera) para a linha do banner.
    try { const r = await postWorker('/v1/billing/status', {}); if (r?.ok && r.subscription) status = r.subscription; } catch { /* fallback: só os campos do perfil */ }
    if (!current()) return cleanup;
  }

  const plan = planById(tier);
  const sub = status || (tier !== 'none' && xp?.premiumExpiresAt
    ? { tier, benefitsActive: true, autoRenewing: false, expiresAt: typeof xp.premiumExpiresAt === 'string' ? xp.premiumExpiresAt : null }
    : null);
  const banner = tier !== 'none' && plan
    ? `<a class="premium__banner" href="/minha-assinatura" data-link style="--premium-accent:${plan.accentColor}">
        <span class="premium__banner-icon" aria-hidden="true">${tier === 'ultra' ? '♛' : '⚡'}</span>
        <span class="premium__banner-body">
          <span class="premium__banner-title">Você é assinante ${esc(plan.name)}</span>
          <span class="premium__banner-line">${esc(activeBannerLine(sub))}</span>
        </span>
        <span class="premium__banner-link">Minha assinatura ›</span>
      </a>`
    : '';
  // Cortesia só quando o backend confirma a concessão manual — sem o
  // status, não dá para distinguir cortesia de assinatura Play.
  const courtesy = user && tier !== 'none' && status?.manualGrant
    ? `<p class="premium__chip">Seu ${esc(plan.name)} atual é uma cortesia${status.manualGrant.expiresAt ? ` até ${esc(formatExpiry(status.manualGrant.expiresAt))}` : ''}.</p>`
    : '';

  $app.innerHTML = `<div class="wrap narrow">
    <nav class="crumbs" aria-label="Você está em"><a href="/" data-link>Início</a><span>Premium</span></nav>
    <div class="premium__head">
      <h1 class="page-title premium__title">Premium</h1>
      <p class="premium__sub">Suba de nível mais rápido e navegue sem anúncios.</p>
    </div>
    ${banner}
    ${courtesy}
    ${tier === 'none' ? `<h2 class="premium__sub" style="font-size:22px;font-weight:900;color:#fff;margin-bottom:4px">Escolha seu plano</h2>
    <p class="premium__sub" style="margin-bottom:18px">Suba de nível mais rápido e navegue sem anúncios.</p>` : ''}
    <div class="premium__grid">
      ${PREMIUM_PLANS.map((p) => planCardHtml(p, { current: p.id === tier })).join('')}
    </div>
    ${comparisonTableHtml()}
    ${tier === 'none' ? `<a class="premium__cta" href="${esc(CONFIG.playStoreUrl)}" target="_blank" rel="noopener">Assinar pelo aplicativo</a>` : ''}
    ${premiumFooterHtml}
  </div>`;
  return cleanup;
}

/** Página /minha-assinatura — exige login. Fonte da verdade: /v1/billing/status. */
export async function mountSubscriptionPage(host) {
  const { $app, current } = host;
  ensurePremiumCss();
  const { cleanup } = makeCleanup(host);
  try { host.setMeta({ title: 'Minha assinatura', path: '/minha-assinatura', robots: 'noindex,nofollow' }); } catch { /* ignore */ }

  let user = null;
  try { user = await F.currentUser(); } catch { /* segue sem usuário */ }
  if (!current()) return cleanup;
  if (!user) {
    $app.innerHTML = `<div class="wrap narrow"><nav class="crumbs" aria-label="Você está em"><a href="/" data-link>Início</a><span>Minha assinatura</span></nav>
      <h1 class="page-title">Minha assinatura</h1>
      <div class="empty"><h2>Entre para ver sua assinatura</h2>
      <p>Você precisa estar logado para ver os detalhes da sua assinatura Premium.</p>
      <div class="empty__actions"><a class="btn" href="/entrar?next=/minha-assinatura" data-link>Entrar</a><a class="btn btn--ghost" href="/cadastro" data-link>Criar conta</a></div></div></div>`;
    return cleanup;
  }

  $app.innerHTML = `<div class="wrap narrow"><nav class="crumbs" aria-label="Você está em"><a href="/" data-link>Início</a><span>Minha assinatura</span></nav>
    <h1 class="page-title">Minha assinatura</h1><p class="premium__error">Carregando…</p></div>`;

  // 1) Backend (Google Play) — fonte da verdade.
  let status = null;
  let statusFailed = false;
  try {
    const r = await postWorker('/v1/billing/status', {});
    if (r && r.ok) status = r;
    else statusFailed = true;
  } catch { statusFailed = true; }
  if (!current()) return cleanup;

  // 2) Fallback: campos de users_xp (mesma regra do app).
  let xp = null;
  try { xp = await F.getXpProfile(user.uid); } catch { /* segue sem perfil */ }
  if (!current()) return cleanup;

  const sub = status?.subscription || null;
  const manual = status?.manualGrant || null;
  const tier = sub ? sub.tier : (manual ? manual.tier : premiumTierFromData(xp));
  const plan = planById(tier);

  const manageBtn = (accent) => `<a class="premium__action" href="${PLAY_SUBSCRIPTIONS_URL}" target="_blank" rel="noopener" style="--premium-accent:${accent}">▶ Gerenciar assinatura</a>`;
  const viewPlansBtn = `<a class="premium__action" href="/premium" data-link style="--premium-accent:#ff7a1a">♛ Ver planos</a>`;

  let body = '';
  if (sub) {
    const notice = subscriptionNotice(sub);
    const rows = [
      sub.startedAt ? `<div class="premium__row"><span class="premium__row-label">Início</span><span class="premium__row-value">${esc(formatExpiry(sub.startedAt))}</span></div>` : '',
      sub.expiresAt ? `<div class="premium__row"><span class="premium__row-label">${esc(subscriptionDateLabel(sub))}</span><span class="premium__row-value">${esc(formatExpiry(sub.expiresAt))}</span></div>` : '',
      `<div class="premium__row"><span class="premium__row-label">Renovação automática</span><span class="premium__row-value">${sub.benefitsActive && sub.autoRenewing ? 'Ativada' : 'Desativada'}</span></div>`,
    ].join('');
    body = `<div class="premium__subcard" style="--premium-accent:${plan.accentColor}">
        <div class="premium__subcard-head">
          <span class="premium__subcard-icon" style="background:linear-gradient(135deg, ${plan.gradient[0]}, ${plan.gradient[1]});color:${tier === 'ultra' ? 'rgba(0,0,0,.85)' : '#fff'}" aria-hidden="true">${tier === 'ultra' ? '♛' : '⚡'}</span>
          <span><span class="premium__subcard-plan">Plano ${esc(plan.name)}</span><br><span class="premium__subcard-sub">Assinante Horizonte News</span></span>
        </div>
        <span class="premium__status">${esc(subscriptionStatusLabel(sub))}</span>
        <div class="premium__rows">${rows}</div>
      </div>
      ${notice ? `<div class="premium__notice premium__notice--warn" role="status">ⓘ<span>${esc(notice)}</span></div>` : ''}
      ${manageBtn(plan.accentColor)}`;
  } else if (tier !== 'none' && plan) {
    // Plano liberado, sem detalhes do Google (cortesia do admin ou backend
    // ainda confirmando) — espelha o segundo ramo de my_subscription_screen.
    const exp = premiumExpiresAtMs(xp);
    const isTrial = manual?.trial === true;
    const statusText = manual ? (isTrial ? 'Cortesia de teste' : 'Cortesia') : 'Ativa';
    body = `<div class="premium__subcard" style="--premium-accent:${plan.accentColor}">
        <div class="premium__subcard-head">
          <span class="premium__subcard-icon" style="background:linear-gradient(135deg, ${plan.gradient[0]}, ${plan.gradient[1]});color:${tier === 'ultra' ? 'rgba(0,0,0,.85)' : '#fff'}" aria-hidden="true">${tier === 'ultra' ? '♛' : '⚡'}</span>
          <span><span class="premium__subcard-plan">Plano ${esc(plan.name)}</span><br><span class="premium__subcard-sub">Assinante Horizonte News</span></span>
        </div>
        <span class="premium__status">${esc(statusText)}</span>
        ${exp ? `<div class="premium__rows"><div class="premium__row"><span class="premium__row-label">Válido até</span><span class="premium__row-value">${esc(formatExpiry(exp))}</span></div></div>` : ''}
      </div>
      <div class="premium__notice" role="status">ⓘ<span>Este plano foi concedido pela equipe do Horizonte News, não por uma assinatura da Google Play. Você pode assinar um plano normalmente quando quiser.</span></div>
      ${viewPlansBtn}`;
  } else {
    body = `<div class="premium__empty">
        <div class="premium__empty-icon" aria-hidden="true">♛</div>
        <p class="premium__empty-title">Você não tem uma assinatura ativa</p>
      </div>
      ${viewPlansBtn}`;
  }

  const fallbackNote = statusFailed && (sub || tier !== 'none')
    ? `<p class="premium__hint">Não foi possível confirmar na loja — mostrando os dados do seu perfil.</p>`
    : '';
  const restoreHint = `<p class="premium__hint" style="margin-top:12px">Reinstalou o app, trocou de celular ou o Premium não apareceu? Assine ou restaure suas compras no aplicativo, na sua conta Google Play.</p>`;

  $app.innerHTML = `<div class="wrap narrow">
    <nav class="crumbs" aria-label="Você está em"><a href="/" data-link>Início</a><span>Minha assinatura</span></nav>
    <h1 class="page-title">Minha assinatura</h1>
    ${body}
    ${fallbackNote}
    ${restoreHint}
  </div>`;
  return cleanup;
}
