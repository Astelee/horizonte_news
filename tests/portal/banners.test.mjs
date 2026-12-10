// Testes dos banners da home (paridade site↔app — itens 2 e 3).
// Rodar:  TZ=America/Fortaleza node --test tests/portal/banners.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  isXpEventActive, xpEventConfig, xpEventStatus, xpEventMultiplierAt,
  xpEventNextChange, xpEventUntilText, xpEventTitle,
} from '../../public/portal/js/api.js';
import { findUrgentPost, isUrgentPost, urgentBannerHtml, xpEventBannerHtml } from '../../public/portal/js/banners.js';

// ── Banner urgente ────────────────────────────────────────────────────────
const feed = (cats) => cats.map((category, i) => ({ id: `p${i}`, title: `Notícia ${i}`, category }));

test('findUrgentPost: primeira urgente/plantão entre as 12 mais recentes', () => {
  assert.equal(findUrgentPost(feed(['Horizonte', 'Urgente', 'Plantão'])).id, 'p1');
  assert.equal(findUrgentPost(feed(['Horizonte', 'Plantão'])).id, 'p1');
  assert.equal(findUrgentPost(feed(['Horizonte', 'Brasil'])), null);
  assert.equal(findUrgentPost([]), null);
  assert.equal(findUrgentPost(null), null);
});

test('findUrgentPost: case-insensitive, COM acento (plantao sem acento não casa)', () => {
  assert.equal(isUrgentPost({ category: 'URGENTE' }), true);
  assert.equal(isUrgentPost({ category: 'Plantão' }), true);
  assert.equal(isUrgentPost({ category: 'plantao' }), false);
  assert.equal(isUrgentPost({ category: 'Urgente!' }), false);
  assert.equal(isUrgentPost({}), false);
});

test('findUrgentPost: só os 12 primeiros do feed (13ª urgente não aparece)', () => {
  const cats = Array(12).fill('Horizonte');
  cats.push('Urgente');
  assert.equal(findUrgentPost(feed(cats)), null);
  cats[11] = 'Urgente';
  assert.equal(findUrgentPost(feed(cats)).id, 'p11');
});

test('urgentBannerHtml: link para a matéria, label e título (máx 2 linhas no CSS)', () => {
  const html = urgentBannerHtml({ id: 'abc', title: 'Chuva forte em Horizonte', category: 'Urgente' });
  assert.match(html, /class="breaking-banner"/);
  assert.match(html, /href="\/materia\/abc\/chuva-forte-em-horizonte"/);
  assert.match(html, /PLANTÃO · URGENTE/);
  assert.match(html, /Chuva forte em Horizonte/);
  assert.equal(urgentBannerHtml(null), '');
});

// ── Evento de XP ──────────────────────────────────────────────────────────
const NOW = Date.parse('2026-12-10T12:00:00-03:00'); // quinta, 12h em Fortaleza
const hour = (h, m = 0) => new Date(2026, 11, 10, h, m).getTime();
const day = (d, h = 0, m = 0) => new Date(2026, 11, d, h, m).getTime();

test('xpEventConfig: multiplicador clamp 2..3, ausente = 2; timestamps ISO viram ms', () => {
  assert.deepEqual(xpEventConfig({}), { enabled: false, multiplier: 2, startsAt: null, endsAt: null });
  assert.equal(xpEventConfig({ xpEventMultiplier: 9 }).multiplier, 3);
  assert.equal(xpEventConfig({ xpEventMultiplier: 1 }).multiplier, 2);
  assert.equal(xpEventConfig({ xpEventMultiplier: 2.9 }).multiplier, 2);
  const c = xpEventConfig({ xpEventEnabled: true, xpEventStartsAt: '2026-12-10T10:00:00-03:00', xpEventEndsAt: new Date('2026-12-11T10:00:00-03:00') });
  assert.equal(c.enabled, true);
  assert.equal(c.startsAt, Date.parse('2026-12-10T10:00:00-03:00'));
  assert.equal(c.endsAt, Date.parse('2026-12-11T10:00:00-03:00'));
});

test('xpEventStatus: off/scheduled/active/ended (igual ao app)', () => {
  assert.equal(xpEventStatus({}, NOW), 'off');
  assert.equal(xpEventStatus({ xpEventEnabled: false, xpEventStartsAt: hour(9), xpEventEndsAt: hour(18) }, NOW), 'off');
  assert.equal(xpEventStatus({ xpEventEnabled: true, xpEventStartsAt: hour(13) }, NOW), 'scheduled');
  assert.equal(xpEventStatus({ xpEventEnabled: true, xpEventStartsAt: hour(9), xpEventEndsAt: hour(18) }, NOW), 'active');
  assert.equal(xpEventStatus({ xpEventEnabled: true }, NOW), 'active'); // sem início = vale já
  assert.equal(xpEventStatus({ xpEventEnabled: true, xpEventEndsAt: hour(11) }, NOW), 'ended');
  assert.equal(xpEventStatus({ xpEventEnabled: true, xpEventEndsAt: hour(12) }, NOW), 'ended'); // fim exato = encerrado
  assert.equal(isXpEventActive({ xpEventEnabled: true, xpEventStartsAt: hour(9), xpEventEndsAt: hour(18) }, NOW), true);
  assert.equal(isXpEventActive({ xpEventEnabled: true, xpEventEndsAt: hour(11) }, NOW), false);
  assert.equal(xpEventMultiplierAt({ xpEventEnabled: true, xpEventMultiplier: 3, xpEventStartsAt: hour(9) }, NOW), 3);
  assert.equal(xpEventMultiplierAt({}, NOW), 1);
});

test('xpEventNextChange: próxima fronteira (início ou fim), null sem mudança futura', () => {
  assert.equal(xpEventNextChange({}, NOW), null);
  assert.equal(xpEventNextChange({ xpEventEnabled: true, xpEventStartsAt: hour(13) }, NOW), hour(13));
  assert.equal(xpEventNextChange({ xpEventEnabled: true, xpEventStartsAt: hour(9), xpEventEndsAt: hour(18) }, NOW), hour(18));
  assert.equal(xpEventNextChange({ xpEventEnabled: true }, NOW), null); // aberto, sem fim
  assert.equal(xpEventNextChange({ xpEventEnabled: true, xpEventEndsAt: hour(11) }, NOW), null);
});

test('xpEventUntilText: hoje/amanhã/dia da semana/meia-noite/por tempo limitado', () => {
  const base = { xpEventEnabled: true, xpEventStartsAt: hour(9) };
  assert.equal(xpEventUntilText({ ...base }, NOW), 'por tempo limitado');
  assert.equal(xpEventUntilText({ ...base, xpEventEndsAt: hour(15, 30) }, NOW), 'até hoje às 15:30');
  assert.equal(xpEventUntilText({ ...base, xpEventEndsAt: day(11, 9, 5) }, NOW), 'até amanhã às 09:05');
  assert.equal(xpEventUntilText({ ...base, xpEventEndsAt: day(13, 20, 0) }, NOW), 'até domingo às 20:00'); // 13/12/2026 é domingo
  assert.equal(xpEventUntilText({ ...base, xpEventEndsAt: day(12, 0, 0) }, NOW), 'até sexta à meia-noite'); // fim à 00:00 de sábado = sexta à meia-noite
});

test('xpEventTitle: 2x DOBRO, 3x TRIPLO', () => {
  assert.equal(xpEventTitle(2), 'XP EM DOBRO ATIVO!');
  assert.equal(xpEventTitle(3), 'XP EM TRIPLO ATIVO!');
  assert.equal(xpEventTitle(1), 'XP 1x ATIVO!');
});

test('xpEventBannerHtml: só aparece no evento ativo, com o texto do app', () => {
  const active = { xpEventEnabled: true, xpEventMultiplier: 2, xpEventStartsAt: hour(9), xpEventEndsAt: hour(18) };
  const html = xpEventBannerHtml(active, NOW);
  assert.match(html, /class="xp-event-banner"/);
  assert.match(html, /XP EM DOBRO ATIVO!/);
  assert.match(html, /Leia, comente, compartilhe e fique online para ganhar 2x XP — até hoje às 18:00/);
  assert.equal(xpEventBannerHtml({ xpEventEnabled: true, xpEventMultiplier: 3, xpEventStartsAt: hour(9) }, NOW).includes('XP EM TRIPLO ATIVO!'), true);
  assert.equal(xpEventBannerHtml({}, NOW), '');
  assert.equal(xpEventBannerHtml({ xpEventEnabled: true, xpEventEndsAt: hour(11) }, NOW), '');
  assert.equal(xpEventBannerHtml({ xpEventEnabled: true, xpEventStartsAt: hour(13) }, NOW), '');
});
