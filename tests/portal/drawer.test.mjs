// Testes do drawer do portal (versão logada igual à do app).
// Rodar:  node --test tests/portal/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildDrawerModel, escapeHtml } from '../../public/portal/js/drawer-model.js';

const USER = { uid: 'U1' };
const XP30 = { totalXp: 50854, checkinStreak: 3 }; // nível 30, como no print do app
const labels = (m) => m.sections.flatMap((s) => s.items.map((i) => i.label));
const item = (m, id) => m.sections.flatMap((s) => s.items).find((i) => i.id === id);

test('logado: selos Nv. e fogo, e "Entrar" some do menu', () => {
  const m = buildDrawerModel({ user: USER, xp: XP30, path: '/' });
  assert.equal(m.loggedIn, true);
  assert.equal(m.level, 30);
  assert.equal(m.levelBadge, 'Nv. 30');
  assert.equal(m.streakBadge, '🔥 3');
  assert.equal(item(m, 'perfil').badgeText, 'Nv. 30');
  assert.equal(item(m, 'checkin').badgeText, '🔥 3');
  assert.ok(!labels(m).some((l) => /entrar/i.test(l)));
  assert.deepEqual(m.sections.map((s) => s.title), ['Menu Principal', 'Suporte']);
});

test('logado: rotas reais do portal, na ordem do app (Etapa 5)', () => {
  const m = buildDrawerModel({ user: USER, xp: XP30, path: '/' });
  assert.deepEqual(labels(m), ['Início', 'Meu Perfil', 'Pet', 'Check-in Diário', 'Ranking', 'Notícias Salvas', 'Pesquisar', 'Mais Lidas', 'Atendimento', 'Fale Conosco', 'Configurações']);
  assert.equal(item(m, 'pet').href, '/pets'); // Pet existe no portal desde a etapa "Pets no portal"
  assert.equal(item(m, 'pet').icon, 'paw');
  assert.equal(item(m, 'checkin').href, '/check-in'); // tela dedicada (Etapa 5)
  assert.equal(item(m, 'favoritos').href, '/favoritos'); // só local, como no app
  assert.equal(item(m, 'mais-lidas').href, '/mais-lidas'); // página dedicada (Etapa 5)
  assert.equal(item(m, 'atendimento').href, '/atendimento'); // chat de suporte (Etapa 5)
  assert.equal(item(m, 'fale-conosco').href, '/contato');
  assert.equal(item(m, 'configuracoes').href, '/configuracoes');
  assert.equal(item(m, 'ranking').href, '/ranking');
  assert.equal(item(m, 'busca').href, '/busca');
});

test('omitidos: só Administração (Etapa 5 devolveu os demais itens)', () => {
  const m = buildDrawerModel({ user: USER, xp: XP30, path: '/' });
  for (const gone of ['Administração', 'Admin']) {
    assert.ok(!labels(m).includes(gone), gone);
  }
  for (const back of ['Notícias Salvas', 'Configurações', 'Fale Conosco']) {
    assert.ok(labels(m).includes(back), back); // telas da Etapa 5
  }
  assert.ok(labels(m).includes('Pet')); // Pet NÃO é mais omitido: existe em /pets
  assert.equal(m.sections.length, 2); // só Menu Principal e Suporte
});

test('sem dados de XP não quebra: selos somem, menu continua', () => {
  for (const xp of [null, undefined, {}]) {
    const m = buildDrawerModel({ user: USER, xp, path: '/' });
    assert.equal(m.loggedIn, true);
    assert.equal(m.levelBadge, null);
    assert.equal(m.streakBadge, null);
    assert.equal(item(m, 'perfil').badgeText, null);
    assert.equal(item(m, 'checkin').badgeText, null);
  }
  const zero = buildDrawerModel({ user: USER, xp: { totalXp: 0, checkinStreak: 0 }, path: '/' });
  assert.equal(zero.levelBadge, 'Nv. 1');
  assert.equal(zero.streakBadge, null); // sequência 0 esconde o selo de fogo
});

test('item ativo corresponde ao caminho (empate de rota fica com o primeiro item)', () => {
  assert.equal(buildDrawerModel({ user: USER, xp: XP30, path: '/ranking' }).activeId, 'ranking');
  assert.equal(buildDrawerModel({ user: USER, xp: XP30, path: '/pets' }).activeId, 'pet');
  assert.equal(buildDrawerModel({ user: USER, xp: XP30, path: '/busca' }).activeId, 'busca');
  assert.equal(buildDrawerModel({ user: USER, xp: XP30, path: '/atendimento' }).activeId, 'atendimento');
  assert.equal(buildDrawerModel({ user: USER, xp: XP30, path: '/contato' }).activeId, 'fale-conosco');
  assert.equal(buildDrawerModel({ user: USER, xp: XP30, path: '/check-in' }).activeId, 'checkin');
  assert.equal(buildDrawerModel({ user: USER, xp: XP30, path: '/favoritos' }).activeId, 'favoritos');
  assert.equal(buildDrawerModel({ user: USER, xp: XP30, path: '/mais-lidas' }).activeId, 'mais-lidas');
  assert.equal(buildDrawerModel({ user: USER, xp: XP30, path: '/configuracoes' }).activeId, 'configuracoes');
  const perfil = buildDrawerModel({ user: USER, xp: XP30, path: '/perfil' });
  assert.equal(perfil.activeId, 'perfil');
  assert.equal(item(perfil, 'checkin').active, false);
  const home = buildDrawerModel({ user: USER, xp: XP30, path: '/' });
  assert.equal(home.activeId, 'inicio');
  assert.equal(item(home, 'mais-lidas').active, false);
  assert.equal(buildDrawerModel({ user: USER, xp: XP30, path: '/categoria/horizonte' }).activeId, null);
  assert.equal(buildDrawerModel({ user: USER, xp: XP30, path: '/ranking/' }).activeId, 'ranking'); // barra final
});

test('deslogado: sem seções logadas; o menu atual continua no HTML', () => {
  const m = buildDrawerModel({ user: null, xp: null, path: '/' });
  assert.equal(m.loggedIn, false);
  assert.deepEqual(m.sections, []);
  assert.equal(m.activeId, null);
  const html = fs.readFileSync(new URL('../../public/index.html', import.meta.url), 'utf8');
  for (const kept of ['Entrar / Minha conta', 'Vídeos', 'Ranking', 'Sobre', 'Contato', 'Anuncie', 'Baixar o app']) {
    assert.ok(html.includes(kept), kept);
  }
  assert.ok(html.includes('id="drawer-user" hidden')); // versão logada começa oculta
  assert.ok(html.includes('data-drawer-item="pet"')); // item Pet no drawer logado
  assert.ok(html.includes('href="/pets"'));
  assert.ok(html.includes('Versão 1.0.1 © Horizonte News'));
  assert.ok(html.includes('<script type="module" src="/portal/js/drawer.js?v=')); // versionado (?v=) contra o cache de 4h
  assert.ok(html.includes('data-badge="level"') && html.includes('data-badge="streak"'));
});

test('drawer.js é isolado: não importa app.js nem auth-ui.js', () => {
  const js = fs.readFileSync(new URL('../../public/portal/js/drawer.js', import.meta.url), 'utf8');
  assert.equal(/import\s+[^;]*auth-ui/.test(js), false);
  assert.equal(/from\s+'\.\/app\.js'/.test(js), false);
  assert.match(js, /watchXpProfile/); // selos atualizam sem recarregar
  // A escuta de login NÃO depende de indício de sessão: entrar na mesma
  // página (popup do Google, sem recarregar) troca o drawer na hora.
  assert.equal(/hasSessionHint/.test(js), false);
  assert.equal(/if\s*\(\s*!hint\s*\)\s*return/.test(js), false);
  assert.match(js, /await F\.onUserChange\(/); // registrado sempre, sem porta
});

test('CSS do drawer logado e do perfil existe', () => {
  const css = fs.readFileSync(new URL('../../public/portal/css/portal.css', import.meta.url), 'utf8');
  for (const sel of ['.drawer__head', '.drawer__sec', '.drawer__item', '.drawer__ic', '.drawer__badge', '.drawer__badge--fire', '.drawer__foot', '.drawer a.drawer__item.is-active']) {
    assert.ok(css.includes(sel), sel);
  }
  assert.match(css, /\.profile__id \.lvl\{[^}]*linear-gradient\(90deg,var\(--lvl-g1,var\(--or\)\),var\(--lvl-g2,var\(--or-l\)\)\)/); // pílula do título no gradiente do nível (fallback laranja)
});

test('escape de HTML dos selos/textos', () => {
  assert.equal(escapeHtml('<Nv. "30"> & \'x\''), '&lt;Nv. &quot;30&quot;&gt; &amp; &#39;x&#39;');
  assert.equal(escapeHtml(null), '');
});

test('selo do atendimento: badge support no item, 99+, some em 0', () => {
  const m = buildDrawerModel({ user: USER, xp: XP30, path: '/', supportUnread: 3 });
  assert.equal(m.supportBadge, '3');
  assert.equal(item(m, 'atendimento').badgeText, '3');
  assert.equal(buildDrawerModel({ user: USER, xp: XP30, path: '/', supportUnread: 150 }).supportBadge, '99+');
  assert.equal(buildDrawerModel({ user: USER, xp: XP30, path: '/', supportUnread: 0 }).supportBadge, null);
  assert.equal(item(buildDrawerModel({ user: USER, xp: XP30, path: '/' }), 'atendimento').badgeText, null);
  const html = fs.readFileSync(new URL('../../public/index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('data-badge="support"'), 'o HTML tem o selo do atendimento');
  assert.ok(html.includes('drawer__badge--red'), 'o selo do atendimento é vermelho');
  const css = fs.readFileSync(new URL('../../public/portal/css/portal.css', import.meta.url), 'utf8');
  assert.ok(css.includes('.drawer__badge--red'), 'CSS do selo vermelho existe');
  const js = fs.readFileSync(new URL('../../public/portal/js/drawer.js', import.meta.url), 'utf8');
  assert.match(js, /watchSupportUnread/);
});