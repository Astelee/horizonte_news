// Testes da Etapa 2 da paridade (perfil completo): prévia do próximo nível,
// seção Premium e ações de conta. Espelham o app:
//   lib/config/badge_config.dart (cores, gradientes, nextLevelUnlock),
//   lib/screens/profile_screen.dart (_buildNextLevelPreview, _buildAccountActions),
//   lib/widgets/premium_profile_section.dart,
//   lib/config/premium_config.dart (tiers, multiplicadores),
//   lib/services/subscription_state_service.dart (formatDatePt).
// Rodar:  TZ=America/Fortaleza node --test tests/portal/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  MAX_LEVEL, LEVEL_COLORS, LEVEL_GRADIENTS, levelColor, levelGradient,
  nextLevelUnlock, buildProgress, xpRequiredForLevel,
} from '../../public/portal/js/levels.js';
import {
  nextLevelPreviewHtml, premiumSectionHtml, profileActionsHtml,
  formatDatePt, canShowAge, PREMIUM_TIERS,
} from '../../public/portal/js/profile-sections.js';

const css = fs.readFileSync(new URL('../../public/portal/css/portal.css', import.meta.url), 'utf8');
const ui = fs.readFileSync(new URL('../../public/portal/js/auth-ui.js', import.meta.url), 'utf8');

test('nextLevelUnlock: tabela exata do BadgeConfig (banda por nível)', () => {
  const cases = [
    [1, 'Cor de nível personalizada'], [2, 'Nova tag exclusiva'],
    [3, 'Primeiras partículas no avatar'], [4, 'Moldura animada + tag Incomum'],
    [5, 'Moldura animada + tag Incomum'], [6, 'Anel giratório na moldura'],
    [7, 'Mais partículas orbitais + tag Rara'], [8, 'Mais partículas orbitais + tag Rara'],
    [9, '🏆 Glow intenso + brilho dourado'], [10, 'Tag ESPECIAL + espessura extra no anel'],
    [12, 'Efeitos de partículas avançados + tag ÉPICA'],
    [15, 'Pulso no avatar + tag HEROICA'],
    [18, 'Halo cósmico + estrelas orbitais + tag LENDÁRIA'],
    [21, 'Aura 360° dinâmica + tag MÍTICA'],
    [24, '✨ Marca exclusiva SUPREMA + partículas máximas'],
    [27, 'Título máximo de Horizonte Elite'], [29, 'Título máximo de Horizonte Elite'],
  ];
  for (const [level, unlock] of cases) assert.equal(nextLevelUnlock(level), unlock, `nível ${level}`);
  assert.equal(nextLevelUnlock(30), null, 'nível máximo não tem próximo');
});

test('cores e gradientes por nível: 30, sem repetição de cor sólida', () => {
  assert.equal(LEVEL_COLORS.length, 30);
  assert.equal(LEVEL_GRADIENTS.length, 30);
  assert.equal(new Set(LEVEL_COLORS).size, 30);
  assert.equal(levelColor(1), '#90A4AE');
  assert.equal(levelColor(30), '#FFF176');
  assert.deepEqual(levelGradient(10), ['#B8860B', '#FFD700']);
  assert.deepEqual(levelGradient(30), ['#FF3D00', '#FFF176']);
});

test('prévia do próximo nível: título, desbloqueio e XP restante reais', () => {
  const p1 = nextLevelPreviewHtml(buildProgress({ totalXp: 0 }));
  assert.match(p1, /Próximo nível: Leitor Iniciante/);
  assert.match(p1, /Desbloqueia: Cor de nível personalizada/);
  assert.ok(p1.includes(`>${xpRequiredForLevel(2)} XP<`), '35 XP restantes no nível 1');
  assert.ok(p1.includes('>2<'), 'círculo com o número do próximo nível');
  const xp10 = xpRequiredForLevel(10);
  const p10 = nextLevelPreviewHtml(buildProgress({ totalXp: xp10 }));
  assert.match(p10, /Próximo nível: Membro Destaque/);
  assert.match(p10, /Desbloqueia: Tag ESPECIAL \+ espessura extra no anel/);
  assert.ok(p10.includes(`>${xpRequiredForLevel(11) - xp10} XP<`));
});

test('prévia do próximo nível: nível máximo vira card de conquista', () => {
  const max = nextLevelPreviewHtml(buildProgress({ totalXp: 10 ** 9 }));
  assert.match(max, /Nível máximo alcançado!/);
  assert.match(max, /Você chegou ao topo do Horizonte News/);
  assert.equal(max.includes('Próximo nível'), false);
});

test('Premium: sem plano mostra o banner da oferta, sem inventar planos', () => {
  for (const xp of [{}, { premiumTier: 'gold' }, { premiumTier: 'pro', premiumExpiresAt: Date.UTC(2026, 0, 1) }]) {
    const html = premiumSectionHtml(xp, Date.UTC(2026, 11, 9, 12));
    assert.match(html, /Seja Premium/);
    assert.match(html, /Suba de nível mais rápido e remova anúncios/);
    assert.match(html, /Assinatura gerenciada no aplicativo Horizonte News/);
    assert.equal(html.includes('Minha assinatura'), false);
  }
});

test('Premium: assinante vê o tier e a validade no formato do app', () => {
  const now = Date.UTC(2026, 11, 9, 12);
  const pro = premiumSectionHtml({ premiumTier: 'pro', premiumExpiresAt: Date.UTC(2027, 0, 15, 12), premiumSource: 'play' }, now);
  assert.match(pro, /Minha assinatura/);
  assert.ok(pro.includes('>PRO<'));
  assert.match(pro, /Ativo até 15\/01\/2027/);
  const ultra = premiumSectionHtml({ premiumTier: 'ultra', premiumExpiresAt: Date.UTC(2027, 2, 1, 12), premiumTrial: true }, now);
  assert.ok(ultra.includes('>ULTRA<'));
  assert.match(ultra, /Cortesia de teste até 01\/03\/2027/);
  const noExp = premiumSectionHtml({ premiumTier: 'pro', premiumSource: 'play' }, now);
  assert.ok(noExp.includes('>Ativo</span>'));
});

test('Premium: tiers espelham premium_config.dart', () => {
  assert.deepEqual(PREMIUM_TIERS.pro, { label: 'PRO', accent: '#4C8DFF', gradient: ['#4C8DFF', '#2E5FE8'], icon: 'bolt' });
  assert.deepEqual(PREMIUM_TIERS.ultra, { label: 'ULTRA', accent: '#F2B705', gradient: ['#F2B705', '#E08E00'], icon: 'crown' });
  assert.equal(formatDatePt(Date.UTC(2027, 0, 15, 12)), '15/01/2027');
});

test('perfil: só Configurações e Sair da conta (nome/ID/idade/e-mail/check-in/excluir vão p/ Configurações)', () => {
  const html = profileActionsHtml();
  for (const frag of ['href="/configuracoes"', 'Configurações', 'id="logout"', 'Sair da conta']) assert.ok(html.includes(frag), frag);
  for (const frag of ['acc-edit-name', 'acc-edit-username', 'acc-show-age', 'acc-delete', 'Editar nome']) assert.ok(!html.includes(frag), `não deve ter ${frag}`);
});

test('mostrar idade: mínimo de 16 anos completos (regra do app)', () => {
  const today = new Date(2026, 11, 9);
  assert.equal(canShowAge('2010-12-09', today), true, '16 anos hoje');
  assert.equal(canShowAge('2010-12-10', today), false, '15 anos');
  assert.equal(canShowAge('1990-05-20', today), true);
  assert.equal(canShowAge('', today), false);
  assert.equal(canShowAge('não-data', today), false);
});

test('perfil: Premium e prévia entram no repaint ao vivo, na ordem do app', () => {
  const live = ui.slice(ui.indexOf('function liveProfileHtml'), ui.indexOf('async function viewProfile'));
  assert.ok(live.includes('premiumSectionHtml(d)'), 'Premium no live');
  assert.ok(live.includes('nextLevelPreviewHtml(p)'), 'prévia no live');
  assert.ok(live.indexOf('premiumSectionHtml(d)') < live.indexOf('xpcard'), 'Premium antes do cartão de XP');
  assert.ok(live.indexOf('nextLevelPreviewHtml(p)') > live.indexOf('xpcard'), 'prévia depois do cartão de XP');
  assert.ok(live.indexOf('nextLevelPreviewHtml(p)') < live.indexOf('petCardHtml(d)'), 'prévia antes do pet');
});

test('perfil: sem check-in, confirmação de e-mail, editar nome/ID nem excluir; com confirmação ao sair', () => {
  assert.ok(ui.includes('profileActionsHtml()'));
  assert.ok(ui.includes("title: 'Sair da conta?'"));
  for (const frag of ['id="checkin"', 'checkin-btn', 'id="verify"', 'Confirme seu e-mail', 'resendVerification()' , 'acc-edit-name', 'F.updateDisplayName', 'F.changeUsername', 'F.setShowAge', 'deleteOwnAccount']) {
    const body = ui.slice(ui.indexOf('async function viewProfile'), ui.indexOf('function viewRanking') > 0 ? ui.indexOf('function viewRanking') : undefined);
    assert.ok(!body.includes(frag), `perfil não deve conter ${frag}`);
  }
});

test('configurações: nome, ID, idade, e-mail, check-in e excluir conta vivem em account-settings.js', () => {
  const acc = fs.readFileSync(new URL('../../public/portal/js/account-settings.js', import.meta.url), 'utf8');
  for (const frag of ['acc-edit-name', 'acc-edit-username', 'acc-show-age', 'id="acc-birth"', 'id="acc-name-form"',
    'id="acc-username-form"', 'id="checkin-btn"', 'id="resend"', 'id="acc-delete"', 'Excluir conta permanentemente?',
    'deleteOwnAccount(user.uid)', 'F.updateDisplayName(user.uid', 'F.changeUsername(user.uid', 'F.setShowAge(user.uid',
    'F.getPrivateProfile(user.uid)', 'doCheckin()']) assert.ok(acc.includes(frag), frag);
});

test('rodapé do site some nas rotas /perfil e /check-in', () => {
  const app = fs.readFileSync(new URL('../../public/portal/js/app.js', import.meta.url), 'utf8');
  assert.ok(app.includes("classList.toggle('route-sem-rodape', path === '/perfil' || path === '/check-in' || path === '/ranking')"));
  assert.ok(/body\.route-sem-rodape \.ftr[^{]*\{display:none\}/.test(css));
});

test('CSS: classes das novas seções existem', () => {
  for (const cls of ['pf-next', 'pf-next__disc', 'pf-next__pill', 'pf-premium__offer',
    'pf-premium__card', 'pf-premium__chip', 'pf-account__form', 'pf-account__danger',
    'btn--danger', 'cfm-msg', 'cfm-actions']) assert.ok(css.includes(`.${cls}`), `.${cls}`);
  assert.equal(MAX_LEVEL, 30);
});