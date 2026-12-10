// Testes das seções de Missões Diárias e Emblemas do perfil do portal.
// Rodar:  node --test tests/portal/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  ACHIEVEMENTS, MISSIONS, emblemsHtml, escapeHtml, iconSvg,
  missionProgress, missionsHtml, msUntilMidnight,
} from '../../public/portal/js/profile-sections.js';

const FULL = {
  dailyMissions: { articlesRead: 1, commentsPosted: 1, articlesShared: 1, minutesOnline: 1, rewardsCollected: [] },
  achievements: ['first_login', 'first_share'],
};

test('missões: progresso certo, com clamp à meta', () => {
  const p = missionProgress({
    dailyMissions: { articlesRead: 5, commentsPosted: 0, articlesShared: 2, minutesOnline: -3 },
  });
  assert.deepEqual(p.map((m) => [m.id, m.progress, m.target, m.completed]), [
    ['articles', 2, 2, true],   // 5 trava na meta 2
    ['comments', 0, 1, false],
    ['shares', 1, 1, true],     // 2 trava na meta 1
    ['minutes', 0, 1, false],   // negativo trava em 0
  ]);
  assert.equal(p.find((m) => m.id === 'articles').label, 'Ver 2 notícias');
});

test('missões: valores de XP 25/40/15/20 (iguais aos do app)', () => {
  assert.deepEqual(MISSIONS.map((m) => [m.id, m.xp]), [
    ['articles', 25], ['comments', 40], ['shares', 15], ['minutes', 20],
  ]);
  assert.deepEqual(MISSIONS.map((m) => m.target), [2, 1, 1, 1]);
  assert.deepEqual(MISSIONS.map((m) => m.color), ['#FF6B00', '#BA68C8', '#26C6DA', '#66BB6A']);
  assert.deepEqual(MISSIONS.map((m) => m.key), ['articlesRead', 'commentsPosted', 'articlesShared', 'minutesOnline']);
  // rewardKey é a chave em rewardsCollected — IGUAL à do app ('time', não 'minutes').
  assert.deepEqual(MISSIONS.map((m) => m.rewardKey), ['articles', 'comments', 'shares', 'time']);
});

test('missões: sem doc/campo não quebra — tudo 0', () => {
  for (const xp of [null, undefined, {}, { dailyMissions: null }, { dailyMissions: 'x' }]) {
    const p = missionProgress(xp);
    assert.deepEqual(p.map((m) => m.progress), [0, 0, 0, 0]);
    assert.ok(missionsHtml(xp).includes('MISSÕES DIÁRIAS'));
  }
  // Contador em string numérica vale; texto inválido vira 0.
  assert.equal(missionProgress({ dailyMissions: { articlesRead: '2' } })[0].progress, 2);
  assert.equal(missionProgress({ dailyMissions: { articlesRead: 'abc' } })[0].progress, 0);
});

test('contagem "REINICIA EM" no formato HH:MMh', () => {
  // 23h30 local → 30 min até a meia-noite.
  assert.equal(msUntilMidnight(new Date(2026, 11, 9, 23, 30, 0)), 30 * 60 * 1000);
  assert.equal(msUntilMidnight(new Date(2026, 11, 9, 0, 0, 0)), 24 * 3600 * 1000);
  const now = msUntilMidnight();
  assert.ok(now > 0 && now <= 24 * 3600 * 1000);
  const html = missionsHtml(FULL, new Date(2026, 11, 9, 23, 5, 0));
  assert.match(html, /REINICIA EM 00:55h/);
  assert.match(missionsHtml(FULL), /REINICIA EM \d{2}:\d{2}h/);
});

test('missionsHtml: tiles, contagem e XP; concluída ganha selo', () => {
  const html = missionsHtml(FULL);
  assert.ok(html.includes('MISSÕES DIÁRIAS'));
  for (const [label, xp] of [['Ver 2 notícias', '+25 XP'], ['Fazer 1 comentário', '+40 XP'], ['Compartilhar 1 notícia', '+15 XP'], ['Ficar 1 min lendo', '+20 XP']]) {
    assert.ok(html.includes(label), label);
    assert.ok(html.includes(xp), xp);
  }
  assert.ok(html.includes('1/2')); // artigos: 1 de 2
  assert.ok(html.includes('1/1')); // demais: 1 de 1
  assert.ok(html.includes('width:50%')); // barra 1/2
  assert.ok(html.includes('width:100%')); // barra 1/1
  const done = (missionsHtml(FULL).match(/pf-mission--done/g) || []).length;
  assert.equal(done, 3); // comentários, compartilhamento e minutos completos
  // O resgate agora é no portal (botão RESGATAR), não mais "feito no app".
  assert.ok(!html.includes('feito no app'));
  assert.ok(html.includes('resgate o XP aqui mesmo'));
  assert.ok(html.includes('expira à meia-noite'));
});

test('missões: 3 estados — pendente, completa sem resgatar, completa resgatada', () => {
  const claimBtn = '<button type="button" class="pf-mission__claim"';
  // Pendente: barra + selo +N XP, sem botão nem selo de resgatado.
  const pending = missionsHtml({ dailyMissions: { articlesRead: 1, commentsPosted: 0, articlesShared: 0, minutesOnline: 0, rewardsCollected: [] } });
  assert.ok(pending.includes('pf-mission__xp'));
  assert.ok(!pending.includes(claimBtn));
  assert.ok(!pending.includes('Resgatado'));
  // Completa sem resgatar: botão RESGATAR +N XP com data-mission.
  const toClaim = missionsHtml({ dailyMissions: { articlesRead: 2, commentsPosted: 0, articlesShared: 0, minutesOnline: 0, rewardsCollected: [] } });
  assert.ok(toClaim.includes('RESGATAR +25 XP'));
  assert.ok(toClaim.includes('data-mission="articles"'));
  assert.ok(toClaim.includes(claimBtn));
  assert.ok(!toClaim.includes('Resgatado'));
  // Completa resgatada: selo "Resgatado ✓", sem botão.
  const claimed = missionsHtml({ dailyMissions: { articlesRead: 2, commentsPosted: 0, articlesShared: 0, minutesOnline: 0, rewardsCollected: ['articles'] } });
  assert.ok(claimed.includes('Resgatado ✓'));
  assert.ok(claimed.includes('pf-mission__claimed'));
  assert.ok(!claimed.includes(claimBtn));
  assert.ok(!claimed.includes('RESGATAR'));
});

test('missionProgress: claimed só quando a chave está em rewardsCollected', () => {
  const base = { articlesRead: 2, commentsPosted: 1, articlesShared: 1, minutesOnline: 1 };
  const none = missionProgress({ dailyMissions: { ...base, rewardsCollected: [] } });
  assert.deepEqual(none.map((m) => m.claimed), [false, false, false, false]);
  const some = missionProgress({ dailyMissions: { ...base, rewardsCollected: ['articles', 'time'] } });
  assert.deepEqual(some.map((m) => [m.id, m.claimed]), [
    ['articles', true], ['comments', false], ['shares', false], ['minutes', true], // 'time' é a chave dos minutos
  ]);
  // Chave presente mas meta NÃO batida → não é "resgatada" (mostra a barra).
  const early = missionProgress({ dailyMissions: { articlesRead: 1, commentsPosted: 0, articlesShared: 0, minutesOnline: 0, rewardsCollected: ['articles'] } });
  assert.equal(early.find((m) => m.id === 'articles').claimed, false);
  assert.equal(early.find((m) => m.id === 'articles').completed, false);
  // rewardsCollected ausente/inválido não quebra.
  assert.deepEqual(missionProgress({ dailyMissions: base }).map((m) => m.claimed), [false, false, false, false]);
  assert.deepEqual(missionProgress({ dailyMissions: { ...base, rewardsCollected: 'articles' } }).map((m) => m.claimed), [false, false, false, false]);
});

test('emblemas: EXATAMENTE os 10 do app, na mesma ordem', () => {
  assert.equal(ACHIEVEMENTS.length, 10);
  assert.deepEqual(ACHIEVEMENTS.map((a) => a.id), [
    'first_login', '1h_online', '10h_online', 'articles_100', 'first_share',
    'first_comment', 'level_5', 'level_10', 'level_20', 'level_30',
  ]);
  assert.deepEqual(ACHIEVEMENTS.map((a) => a.title), [
    'Primeiro Acesso', '1 Hora Online', '10 Horas Online', 'Leitor Dedicado',
    'Compartilhador', 'Comentarista', 'Veterano', 'Lenda', 'Mítico', 'Horizonte Supremo',
  ]);
  assert.deepEqual(ACHIEVEMENTS.map((a) => a.color), [
    '#29B6F6', '#66BB6A', '#FFCA28', '#FF7043', '#26C6DA',
    '#BA68C8', '#FFEE58', '#FFD700', '#7C4DFF', '#FFF176',
  ]);
  for (const a of ACHIEVEMENTS) {
    assert.ok(a.description && a.icon, a.id);
    assert.match(a.color, /^#[0-9A-F]{6}$/, a.id);
  }
  assert.equal(ACHIEVEMENTS.find((a) => a.id === 'articles_100').description, 'Leu 100 notícias no aplicativo');
});

test('emblemas: desbloqueado/bloqueado e pílula "X / 10"', () => {
  const html = emblemsHtml(FULL);
  assert.ok(html.includes('EMBLEMAS'));
  assert.ok(html.includes('2 / 10'));
  assert.ok(html.includes('OBTIDOS'));
  assert.ok(html.includes('BLOQUEADOS'));
  assert.ok(html.includes('data-emblem-id="first_login"'));
  assert.ok(html.includes('data-emblem-id="level_30"'));
  // Desbloqueado: gradiente da cor; bloqueado: disco cinza.
  assert.ok(html.includes('linear-gradient(135deg, #29B6F6'));
  assert.ok(html.includes('pf-medal--locked'));
  const locked = (html.match(/pf-medal--locked/g) || []).length;
  assert.equal(locked, 8);
  // Ids desconhecidos no array não criam emblema nem quebram nada.
  const extra = emblemsHtml({ achievements: ['first_login', 'id_que_nao_existe', 42, null] });
  assert.ok(extra.includes('1 / 10'));
});

test('emblemas: id legado 100_articles desbloqueia Leitor Dedicado', () => {
  const legacy = emblemsHtml({ achievements: ['100_articles'] });
  assert.ok(legacy.includes('1 / 10'));
  assert.ok(legacy.includes('data-emblem-id="articles_100"'));
  const locked = (legacy.match(/pf-medal--locked/g) || []).length;
  assert.equal(locked, 9);
  const both = emblemsHtml({ achievements: ['articles_100'] });
  assert.ok(both.includes('1 / 10'));
});

test('emblemas: sem doc não quebra — 0 / 10, todos bloqueados', () => {
  for (const xp of [null, undefined, {}, { achievements: null }, { achievements: 'first_login' }]) {
    const html = emblemsHtml(xp);
    assert.ok(html.includes('0 / 10'));
    assert.ok(html.includes('BLOQUEADOS'));
    assert.ok(!html.includes('OBTIDOS'));
    assert.equal((html.match(/pf-medal--locked/g) || []).length, 10);
  }
});

test('ícones: SVG inline, sem emoji; desconhecido usa fallback', () => {
  for (const a of ACHIEVEMENTS) {
    const svg = iconSvg(a.icon);
    assert.match(svg, /^<svg[^>]*viewBox="0 0 24 24"/, a.icon);
    assert.ok(!/[🪙🏅🎖️⭐👑💎🚀⏰⏳🎓💬]/.test(svg));
  }
  assert.match(iconSvg('nao_existe'), /<svg/);
  assert.equal(escapeHtml('<a href="x">&\'y\''), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;y&#39;');
  assert.equal(escapeHtml(null), '');
});

test('CSS das seções existe, com prefixo .pf-', () => {
  // O CSS das seções foi juntado ao portal.css (não há arquivo próprio).
  const css = fs.readFileSync(new URL('../../public/portal/css/portal.css', import.meta.url), 'utf8');
  for (const sel of ['.pf-panel', '.pf-missions', '.pf-emblems', '.pf-mission', '.pf-mission--done', '.pf-medal', '.pf-medal--locked', '.pf-mission__bar', '.pf-mission__xp', '.pf-medal-grid', '.pf-mission__claim', '.pf-mission__claimed', '.hn-toast']) {
    assert.ok(css.includes(sel), sel);
  }
  assert.ok(!/\.pf-[a-z-]+\s*\{[^}]*!important/.test(css)); // sem !important
});
