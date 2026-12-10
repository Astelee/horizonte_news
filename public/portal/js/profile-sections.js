// Seções de Missões Diárias e Emblemas do perfil do portal (/perfil).
// Espelha o perfil do app (lib/screens/profile_screen.dart: _buildDailyMissions
// e _buildAchievementsSection + XpService.getAllAchievements).
// Módulo ES puro (sem DOM global na importação): só gera HTML a partir do
// documento cru de users_xp (o mesmo que watchXpProfile entrega).
//
// O resgate da recompensa ESTÁ aqui: missão completa e não resgatada mostra
// o botão RESGATAR; o clique é tratado na delegação de viewProfile (auth-ui.js),
// que chama POST /v1/xp/mission/claim no Worker — o portal nunca escreve XP
// direto. O repaint ao vivo (watchXpProfile) troca o botão pelo selo
// "Resgatado ✓" quando o servidor confirma.
import { levelColor, levelGradient, levelTitle, nextLevelUnlock, MAX_LEVEL } from './levels.js';
import { isPremiumActive, premiumExpiresAtMs } from './name-style.js';
import { ageOn, parseBirthDate, MIN_AGE } from './user-model.js';

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

// ---------------------------------------------------------------------------
// Ícones (SVG inline simples, traço 24x24; o portal não usa FontAwesome).
// ---------------------------------------------------------------------------
const ICONS = {
  listCheck: '<path d="M9.5 6h11M9.5 12h11M9.5 18h11"/><path d="M3.5 6l1.2 1.2L7 4.9M3.5 12l1.2 1.2L7 10.9M3.5 18l1.2 1.2L7 16.9"/>',
  medal: '<circle cx="12" cy="14.5" r="5"/><path d="M8.8 10.2L6 3h5l1 4.5M15.2 10.2L18 3h-5l-1 4.5"/>',
  newspaper: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 9h7M7 13h10M7 17h6"/><path d="M17.5 9h.01"/>',
  comment: '<path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5c-1.6 0-3.1-.4-4.4-1.1L3 20l1.1-5.1A8.5 8.5 0 1 1 21 11.5z"/>',
  share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 10.7l6.8-4.2M8.6 13.3l6.8 4.2"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  rocket: '<path d="M12 2c2.6 1.9 4.2 4.8 4.2 8.2L13.5 13 12 11.6 10.5 13 7.8 10.2C7.8 6.8 9.4 3.9 12 2z"/><circle cx="12" cy="7" r="1.6"/><path d="M9 14.5L7 20l3-1.2M15 14.5L17 20l-3-1.2"/>',
  hourglass: '<path d="M6 2.5h12M6 21.5h12"/><path d="M8 2.5v3.8l4 4.2 4-4.2V2.5M8 21.5v-3.8l4-4.2 4 4.2v3.8"/>',
  graduationCap: '<path d="M2 9.2L12 4l10 5.2L12 14.4 2 9.2z"/><path d="M6.5 11.8v4.4c0 1.6 2.5 2.8 5.5 2.8s5.5-1.2 5.5-2.8v-4.4"/><path d="M22 9.2v5.3"/>',
  comments: '<path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5c-1.6 0-3.1-.4-4.4-1.1L3 20l1.1-5.1A8.5 8.5 0 1 1 21 11.5z"/><path d="M8.5 11.5h.01M12 11.5h.01M15.5 11.5h.01"/>',
  star: '<path d="M12 2.8l2.8 5.7 6.3.9-4.6 4.4 1.1 6.3L12 17.2l-5.6 2.9 1.1-6.3L2.9 9.4l6.3-.9L12 2.8z"/>',
  crown: '<path d="M3 8.2l4.2 3.8L12 6l4.8 6 4.2-3.8L19.4 18H4.6L3 8.2z"/><path d="M5.5 21h13"/>',
  gem: '<path d="M7 3h10l4 6-9 12L3 9l4-6z"/><path d="M3 9h18M9.3 3L12 9l2.7-6M12 9v12"/>',
  bolt: '<path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/>',
  check: '<path d="M4 12.5l5 5L20 6.5"/>',
};

export function iconSvg(name) {
  const inner = ICONS[name] || ICONS.medal;
  return `<svg class="pf-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
}

// ---------------------------------------------------------------------------
// Missões diárias (app: XpService.mission*Target + UserXpData.daily*).
// Contadores no doc users_xp: mapa dailyMissions
// {articlesRead, commentsPosted, articlesShared, minutesOnline,
//  rewardsCollected}.
// rewardKey é a chave em rewardsCollected — IGUAL à do app
// (XpService._claimMissionReward: 'articles', 'comments', 'shares' e
// 'time' para minutos). O portal resgata pelo Worker; o app resgata
// sozinho conferindo a mesma chave, então um resgate num lado bloqueia
// o outro (sem pagar 2×).
export const MISSIONS = [
  { id: 'articles', key: 'articlesRead', rewardKey: 'articles', label: 'Ver 2 notícias', xp: 25, target: 2, color: '#FF6B00', icon: 'newspaper' },
  { id: 'comments', key: 'commentsPosted', rewardKey: 'comments', label: 'Fazer 1 comentário', xp: 40, target: 1, color: '#BA68C8', icon: 'comment' },
  { id: 'shares', key: 'articlesShared', rewardKey: 'shares', label: 'Compartilhar 1 notícia', xp: 15, target: 1, color: '#26C6DA', icon: 'share' },
  { id: 'minutes', key: 'minutesOnline', rewardKey: 'time', label: 'Ficar 1 min lendo', xp: 20, target: 1, color: '#66BB6A', icon: 'clock' },
];

// Progresso de cada missão, com clamp à meta (como no app: .clamp(0, target)).
// Sem doc/campo → 0, nunca quebra. claimed = meta batida E chave em
// rewardsCollected (antes os dois casos — completa sem resgatar e completa
// resgatada — pareciam iguais).
export function missionProgress(xp) {
  const dm = xp && typeof xp === 'object' && xp.dailyMissions && typeof xp.dailyMissions === 'object'
    ? xp.dailyMissions
    : {};
  const collected = new Set(
    Array.isArray(dm.rewardsCollected) ? dm.rewardsCollected.filter((r) => typeof r === 'string') : [],
  );
  return MISSIONS.map((m) => {
    const progress = clamp(Math.trunc(num(dm[m.key])), 0, m.target);
    const completed = progress >= m.target;
    return { ...m, progress, completed, claimed: completed && collected.has(m.rewardKey) };
  });
}

// Ms até a meia-noite local (o app usa DateTime(now.year, now.month, now.day + 1)).
export function msUntilMidnight(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const midnight = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 0, 0, 0, 0);
  return Math.max(0, midnight - d);
}

function resetLabel(now) {
  const ms = msUntilMidnight(now);
  const hh = String(Math.floor(ms / 3600000)).padStart(2, '0');
  const mm = String(Math.floor(ms / 60000) % 60).padStart(2, '0');
  return `REINICIA EM ${hh}:${mm}h`;
}

export function missionsHtml(xp, now) {
  const missions = missionProgress(xp);
  const tiles = missions.map((m) => {
    const pct = Math.round((m.progress / m.target) * 100);
    // Três estados: incompleta → barra + selo +N XP; completa sem resgatar →
    // botão RESGATAR (o clique é tratado na delegação de viewProfile, em
    // auth-ui.js); completa resgatada → selo "Resgatado ✓".
    const tail = m.claimed
      ? '<span class="pf-mission__claimed">Resgatado ✓</span>'
      : m.completed
        ? `<button type="button" class="pf-mission__claim" data-mission="${escapeHtml(m.id)}">RESGATAR +${m.xp} XP</button>`
        : `<span class="pf-mission__xp">+${m.xp} XP</span>`;
    return `<div class="pf-mission${m.completed ? ' pf-mission--done' : ''}${m.claimed ? ' pf-mission--claimed' : ''}" data-mission="${escapeHtml(m.id)}" style="--pf-c:${m.color}">
      <span class="pf-mission__icon">${m.completed ? iconSvg('check') : iconSvg(m.icon)}</span>
      <span class="pf-mission__body">
        <span class="pf-mission__label">${escapeHtml(m.label)}</span>
        <span class="pf-mission__bar"><span class="pf-mission__fill" style="width:${pct}%"></span></span>
        <span class="pf-mission__count">${m.progress}/${m.target}</span>
      </span>
      ${tail}
    </div>`;
  }).join('');
  return `<section class="pf-panel pf-missions" aria-label="Missões diárias">
    <header class="pf-panel__head">
      <span class="pf-panel__title">${iconSvg('listCheck')}MISSÕES DIÁRIAS</span>
      <span class="pf-pill pf-pill--green">${escapeHtml(resetLabel(now))}</span>
    </header>
    <div class="pf-missions__list">${tiles}</div>
    <p class="pf-panel__note">Complete as missões e resgate o XP aqui mesmo — o que não for resgatado expira à meia-noite.</p>
  </section>`;
}

// ---------------------------------------------------------------------------
// Emblemas / conquistas (app: XpService.getAllAchievements).
// EXATAMENTE estes 10 — o app desbloqueia ~20 ids mas só exibe estes.
// Desbloqueado = o id está em users_xp.achievements (array); articles_100
// também vale quando o array contém o id legado 100_articles.
// ---------------------------------------------------------------------------
export const ACHIEVEMENTS = [
  { id: 'first_login', title: 'Primeiro Acesso', description: 'Entrou no Horizonte News pela primeira vez', icon: 'rocket', color: '#29B6F6' },
  { id: '1h_online', title: '1 Hora Online', description: 'Ficou 1 hora ativo no aplicativo', icon: 'clock', color: '#66BB6A' },
  { id: '10h_online', title: '10 Horas Online', description: 'Ficou 10 horas ativo no aplicativo', icon: 'hourglass', color: '#FFCA28' },
  { id: 'articles_100', title: 'Leitor Dedicado', description: 'Leu 100 notícias no aplicativo', icon: 'graduationCap', color: '#FF7043' },
  { id: 'first_share', title: 'Compartilhador', description: 'Compartilhou uma notícia pela primeira vez', icon: 'share', color: '#26C6DA' },
  { id: 'first_comment', title: 'Comentarista', description: 'Realizou seu primeiro comentário', icon: 'comments', color: '#BA68C8' },
  { id: 'level_5', title: 'Veterano', description: 'Alcançou o nível 5', icon: 'star', color: '#FFEE58' },
  { id: 'level_10', title: 'Lenda', description: 'Alcançou o nível 10', icon: 'crown', color: '#FFD700' },
  { id: 'level_20', title: 'Mítico', description: 'Alcançou o nível 20', icon: 'gem', color: '#7C4DFF' },
  { id: 'level_30', title: 'Horizonte Supremo', description: 'Alcançou o nível máximo: 30', icon: 'crown', color: '#FFF176' },
];

// Tom mais escuro da cor, para o gradiente do disco desbloqueado.
function shade(hex, f) {
  const n = parseInt(String(hex).slice(1), 16);
  const r = Math.round(((n >> 16) & 255) * f);
  const g = Math.round(((n >> 8) & 255) * f);
  const b = Math.round((n & 255) * f);
  return `rgb(${r}, ${g}, ${b})`;
}

export function emblemsHtml(xp) {
  const unlockedIds = new Set(
    xp && typeof xp === 'object' && Array.isArray(xp.achievements)
      ? xp.achievements.filter((a) => typeof a === 'string')
      : [],
  );
  const items = ACHIEVEMENTS.map((a) => ({
    ...a,
    unlocked: unlockedIds.has(a.id) || (a.id === 'articles_100' && unlockedIds.has('100_articles')),
  }));
  const unlocked = items.filter((a) => a.unlocked);
  const locked = items.filter((a) => !a.unlocked);

  const medal = (a) => {
    const disc = a.unlocked
      ? `background:linear-gradient(135deg, ${a.color}, ${shade(a.color, 0.55)})`
      : 'background:#1A1A1A';
    return `<div class="pf-medal${a.unlocked ? '' : ' pf-medal--locked'}" data-emblem-id="${escapeHtml(a.id)}">
      <span class="pf-medal__disc" style="${disc};--pf-c:${a.color}">${iconSvg(a.icon)}</span>
      <span class="pf-medal__title">${escapeHtml(a.title)}</span>
      <span class="pf-medal__desc">${escapeHtml(a.description)}</span>
    </div>`;
  };
  const sectionLabel = (text, color) => `<p class="pf-sec-label" style="color:${color}"><span class="pf-sec-label__dot" style="background:${color}"></span>${escapeHtml(text)}</p>`;

  return `<section class="pf-panel pf-emblems" aria-label="Emblemas">
    <header class="pf-panel__head">
      <span class="pf-panel__title">${iconSvg('medal')}EMBLEMAS</span>
      <span class="pf-pill pf-pill--orange">${unlocked.length} / ${ACHIEVEMENTS.length}</span>
    </header>
    ${unlocked.length ? `${sectionLabel('OBTIDOS', '#43B581')}<div class="pf-medal-grid">${unlocked.map(medal).join('')}</div>` : ''}
    ${locked.length ? `${sectionLabel('BLOQUEADOS', '#333333')}<div class="pf-medal-grid">${locked.map(medal).join('')}</div>` : ''}
  </section>`;
}

// ---------------------------------------------------------------------------
// Prévia do próximo nível (app: profile_screen.dart _buildNextLevelPreview).
// Recebe o progresso já calculado (levels.buildProgress): {level, xpInLevel,
// xpForNext, maxed}. No nível máximo, card de conquista máxima em vez de
// repetir o nível atual como se fosse o próximo.
// Adaptação: o círculo do app mostra o ícone FontAwesome do nível; o portal
// não usa FontAwesome e mostra o número do próximo nível no círculo.
// ---------------------------------------------------------------------------
export function nextLevelPreviewHtml(p) {
  const level = Math.min(MAX_LEVEL, Math.max(1, Math.trunc(Number(p?.level) || 1)));
  const color = levelColor(level);
  if (p?.maxed || level >= MAX_LEVEL) {
    return `<section class="pf-panel pf-next" aria-label="Nível máximo" style="background:linear-gradient(135deg, ${color}1a, ${color}08);border-color:${color}4d">
      <div class="pf-next__row">
        <span class="pf-next__disc" style="background:linear-gradient(135deg, ${levelGradient(level)[0]}, ${levelGradient(level)[1]});box-shadow:0 0 10px ${color}80">${iconSvg('crown')}</span>
        <span class="pf-next__body">
          <span class="pf-next__title" style="color:${color}">Nível máximo alcançado!</span>
          <span class="pf-next__unlock">🏆 Você chegou ao topo do Horizonte News</span>
        </span>
      </div>
    </section>`;
  }
  const next = level + 1;
  const nextColor = levelColor(next);
  const [g0, g1] = levelGradient(next);
  const remaining = Math.max(0, Math.trunc(Number(p?.xpForNext) || 0) - Math.trunc(Number(p?.xpInLevel) || 0));
  return `<section class="pf-panel pf-next" aria-label="Próximo nível" style="background:linear-gradient(135deg, ${nextColor}14, ${nextColor}08);border-color:${nextColor}40">
    <div class="pf-next__row">
      <span class="pf-next__disc" style="background:linear-gradient(135deg, ${g0}, ${g1});box-shadow:0 0 10px ${nextColor}80">${next}</span>
      <span class="pf-next__body">
        <span class="pf-next__title" style="color:${nextColor}">Próximo nível: ${escapeHtml(levelTitle(next))}</span>
        <span class="pf-next__unlock">🎁 Desbloqueia: ${escapeHtml(nextLevelUnlock(level))}</span>
      </span>
      <span class="pf-next__pill" style="background:linear-gradient(135deg, ${g0}, ${g1})">${remaining} XP</span>
    </div>
  </section>`;
}

// ---------------------------------------------------------------------------
// Seção Premium (app: lib/widgets/premium_profile_section.dart).
// Sem plano → banner "Seja Premium" (gradiente dourado #F2B705→#E08E00);
// com plano → cartão "Minha assinatura" (PRO azul / ULTRA dourado, com o
// selo do tier e a validade no formato do app, DD/MM/AAAA). O Premium é
// gerenciado no aplicativo (Google Play): o portal não vende nem inventa
// planos — só mostra o estado real do documento users_xp.
// ---------------------------------------------------------------------------
export const PREMIUM_TIERS = {
  pro: { label: 'PRO', accent: '#4C8DFF', gradient: ['#4C8DFF', '#2E5FE8'], icon: 'bolt' },
  ultra: { label: 'ULTRA', accent: '#F2B705', gradient: ['#F2B705', '#E08E00'], icon: 'crown' },
};

/** DD/MM/AAAA, igual a formatDatePt do app (subscription_state_service.dart). */
export function formatDatePt(ms) {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(d);
}

export function premiumSectionHtml(xp, now = Date.now()) {
  if (!isPremiumActive(xp, now)) {
    return `<section class="pf-panel pf-premium" aria-label="Premium">
      <div class="pf-premium__offer" style="background:linear-gradient(90deg, #F2B705, #E08E00)">
        <span class="pf-premium__disc">${iconSvg('crown')}</span>
        <span class="pf-premium__body">
          <span class="pf-premium__title">Seja Premium</span>
          <span class="pf-premium__sub">Suba de nível mais rápido e remova anúncios</span>
        </span>
      </div>
      <p class="pf-panel__note">Assinatura gerenciada no aplicativo Horizonte News.</p>
    </section>`;
  }
  const tier = PREMIUM_TIERS[xp.premiumTier] || PREMIUM_TIERS.pro;
  const until = premiumExpiresAtMs(xp);
  const subtitle = xp.premiumSource === 'play'
    ? (until != null ? `Ativo até ${formatDatePt(until)}` : 'Ativo')
    : (until != null
      ? `${xp.premiumTrial === true ? 'Cortesia de teste' : 'Cortesia'} até ${formatDatePt(until)}`
      : 'Plano ativo');
  return `<section class="pf-panel pf-premium" aria-label="Minha assinatura">
    <div class="pf-premium__card" style="border-color:${tier.accent}73;box-shadow:0 0 18px ${tier.accent}1a;background:linear-gradient(135deg, ${tier.accent}29, #0A0A0A)">
      <span class="pf-premium__disc" style="background:linear-gradient(135deg, ${tier.gradient[0]}, ${tier.gradient[1]})">${iconSvg(tier.icon)}</span>
      <span class="pf-premium__body">
        <span class="pf-premium__title">Minha assinatura
          <span class="pf-premium__chip" style="color:${tier.accent};background:${tier.accent}2e;border-color:${tier.accent}99">${tier.label}</span>
        </span>
        <span class="pf-premium__sub">${escapeHtml(subtitle)}</span>
      </span>
    </div>
    <p class="pf-panel__note">Assinatura gerenciada no aplicativo Horizonte News.</p>
  </section>`;
}

// ---------------------------------------------------------------------------
// Ações de conta (app: profile_screen.dart _buildAccountActions + settings).
// Casca estática (não entra no repaint ao vivo): editar nome, editar ID,
// "Mostrar minha idade", sair e excluir a conta. A fiação (listeners e
// chamadas ao Firestore) fica em auth-ui.js; aqui só o HTML.
// O portal não tem tela de Configurações (Etapa 5): o botão do app vira os
// dois formulários inline de edição + o seletor de idade.
// ---------------------------------------------------------------------------
export function accountActionsHtml() {
  return `<section class="panel pf-account" aria-label="Conta">
    <h2 class="panel__h">Conta</h2>
    <div class="pf-account__rows">
      <button type="button" class="pf-account__row" id="acc-edit-name"><span>Editar nome</span><span class="muted">Nome de exibição</span></button>
      <button type="button" class="pf-account__row" id="acc-edit-username"><span>Editar ID</span><span class="muted">Seu @ de usuário</span></button>
      <div class="pf-account__row pf-account__row--age">
        <label class="check"><input type="checkbox" id="acc-show-age"> Mostrar minha idade</label>
        <span class="muted pf-account__hint">Sua idade aparece no seu perfil público.</span>
      </div>
      <div class="pf-account__birth" id="acc-birth" hidden>
        <div class="field"><label for="acc-birth-date">Data de nascimento</label>
          <input id="acc-birth-date" name="acc-birth-date" type="date">
          <p class="field__err" id="err-acc-birth-date" role="alert" hidden></p></div>
        <button class="btn" id="acc-birth-save" type="button">Salvar e mostrar idade</button>
      </div>
    </div>
    <form id="acc-name-form" class="pf-account__form" hidden novalidate>
      <div class="field"><label for="acc-name">Nome de exibição</label>
        <input id="acc-name" name="acc-name" type="text" autocomplete="name" maxlength="40" required>
        <p class="field__err" id="err-acc-name" role="alert" hidden></p></div>
      <div class="pf-account__form-actions"><button class="btn" type="submit">Salvar nome</button>
      <button class="btn btn--ghost" type="button" data-cancel>Cancelar</button></div>
    </form>
    <form id="acc-username-form" class="pf-account__form" hidden novalidate>
      <div class="field"><label for="acc-username">ID de usuário</label>
        <input id="acc-username" name="acc-username" type="text" autocomplete="username" maxlength="20" autocapitalize="off" spellcheck="false" required>
        <p class="field__hint">3 a 20 caracteres: letras minúsculas, números e _.</p>
        <p class="field__err" id="err-acc-username" role="alert" hidden></p></div>
      <p class="field__status" id="acc-username-status" aria-live="polite"></p>
      <div class="pf-account__form-actions"><button class="btn" type="submit">Salvar ID</button>
      <button class="btn btn--ghost" type="button" data-cancel>Cancelar</button></div>
    </form>
    <p class="pf-account__msg muted" id="acc-msg" role="status" aria-live="polite"></p>
    <div class="pf-account__danger">
      <a class="btn btn--ghost" href="/ranking" data-link>Ver ranking</a>
      <button class="btn btn--ghost" id="logout" type="button">Sair da conta</button>
      <button class="btn btn--danger" id="acc-delete" type="button">Excluir minha conta</button>
    </div>
  </section>`;
}

/** A idade pode ser exibida? Regra do app: no mínimo 16 anos completos. */
export function canShowAge(birthISO, today = new Date()) {
  const parsed = parseBirthDate(birthISO);
  if (!parsed) return false;
  const local = new Date(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate());
  return ageOn(local, today) >= MIN_AGE;
}
