// Testes do pódio, da barra "minha posição", das partículas e das pílulas
// do ranking (Etapa 3 — paridade site↔app).
// Rodar:  TZ=America/Fortaleza node --test tests/portal/ranking-podium.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  MEDAL_COLORS, PODIUM_HEIGHTS, PODIUM_AVATAR_SIZES,
  podiumModel, myPositionModel, activePremiumTier,
  petInlineHtml, petTagHtml, subscriberBadgeHtml,
  rankingParticlePoints, startRankingParticles, RANKING_PARTICLE_COUNT,
} from '../../public/portal/js/ranking.js';
import { startPetAnim, stopPetAnim } from '../../public/portal/js/pets.js';

const css = fs.readFileSync(new URL('../../public/portal/css/portal.css', import.meta.url), 'utf8');
const ui = fs.readFileSync(new URL('../../public/portal/js/auth-ui.js', import.meta.url), 'utf8');
const petsJs = fs.readFileSync(new URL('../../public/portal/js/pets.js', import.meta.url), 'utf8');
const rankingJs = fs.readFileSync(new URL('../../public/portal/js/ranking.js', import.meta.url), 'utf8');

const list = (n) => Array.from({ length: n }, (_, i) => ({ uid: `u${i + 1}`, totalXp: 1000 - i * 100 }));

// ── Modelo do pódio ─────────────────────────────────────────────────────────
test('podiumModel: divide Top 3 e o restante, na ordem do app (2º, 1º, 3º no HTML)', () => {
  const m = podiumModel(list(5));
  assert.equal(m.first.uid, 'u1');
  assert.equal(m.second.uid, 'u2');
  assert.equal(m.third.uid, 'u3');
  assert.deepEqual(m.rest.map((u) => u.uid), ['u4', 'u5']);
  assert.equal(m.total, 5);
  assert.deepEqual(podiumModel([]), { first: null, second: null, third: null, rest: [], total: 0 });
  assert.deepEqual(podiumModel(list(2)), { first: list(2)[0], second: list(2)[1], third: null, rest: [], total: 2 });
  assert.deepEqual(podiumModel(null), { first: null, second: null, third: null, rest: [], total: 0 });
});

test('pódio: medalhas, alturas e avatares iguais aos do app', () => {
  assert.deepEqual(MEDAL_COLORS, ['#FFD700', '#B0BEC5', '#CD7F32']);
  assert.deepEqual(PODIUM_HEIGHTS, [142, 110, 92]);
  assert.deepEqual(PODIUM_AVATAR_SIZES, [76, 58, 52]);
});

// ── Barra "minha posição" ───────────────────────────────────────────────────
test('myPositionModel: só a partir do 4º lugar (igual ao app: myIndex >= 3)', () => {
  const rows = list(6);
  assert.equal(myPositionModel(rows, 'u1'), null); // pódio
  assert.equal(myPositionModel(rows, 'u3'), null); // pódio
  assert.deepEqual(myPositionModel(rows, 'u4'), { user: rows[3], rank: 4 });
  assert.deepEqual(myPositionModel(rows, 'u6'), { user: rows[5], rank: 6 });
  assert.equal(myPositionModel(rows, 'u99'), null); // fora do Top 100
  assert.equal(myPositionModel(rows, null), null);
  assert.equal(myPositionModel([], 'u1'), null);
});

// ── Tier Premium vigente ────────────────────────────────────────────────────
test('activePremiumTier: mesma regra do app (premiumTierFromData)', () => {
  assert.equal(activePremiumTier({ premiumTier: 'pro' }, 1000), 'pro');
  assert.equal(activePremiumTier({ premiumTier: 'ultra' }, 1000), 'ultra');
  assert.equal(activePremiumTier({ premiumTier: 'ultra', premiumExpiresAt: 2000 }, 1000), 'ultra');
  assert.equal(activePremiumTier({ premiumTier: 'ultra', premiumExpiresAt: 500 }, 1000), 'none'); // expirado
  assert.equal(activePremiumTier({ premiumTier: 'none' }, 1000), 'none');
  assert.equal(activePremiumTier({}, 1000), 'none');
  assert.equal(activePremiumTier(null, 1000), 'none');
  assert.equal(activePremiumTier({ premiumTier: 'pro', premiumExpiresAt: new Date(5000) }, 1000), 'pro');
});

// ── Pílulas ─────────────────────────────────────────────────────────────────
test('petInlineHtml: pílula do PetInline do app (miniatura + nome na cor do pet)', () => {
  const html = petInlineHtml({ level: 1, petId: 'pet_01' });
  assert.match(html, /class="pet-inline"/);
  assert.match(html, /--pet-c:#FF8A3D/);
  assert.match(html, /data-pet-id="pet_01"/);
  assert.match(html, /data-pet-size="22"/);
  assert.match(html, /Raposa Aurora/);
});

test('petInlineHtml/petTagHtml: pet desconhecido usa o fallback do nível', () => {
  assert.match(petInlineHtml({ level: 30, petId: 'pet_xx' }), /Dragão Cósmico/);
  assert.match(petInlineHtml({ level: 1, petId: null }), /Raposa Aurora/);
  const tag = petTagHtml({ level: 12, petId: 'pet_12' });
  assert.match(tag, /class="pet-tag"/);
  assert.match(tag, /DRAGÃO RUBI/); // PetTag: nome em maiúsculas, sem canvas
  assert.equal(tag.includes('<canvas'), false);
});

test('subscriberBadgeHtml: losango dourado com rótulo de assinante', () => {
  const html = subscriberBadgeHtml(13);
  assert.match(html, /class="sub-badge"/);
  assert.match(html, /width:13px;height:13px/); // compact: ocupa só size × size
  assert.match(html, /aria-label="Assinante Premium"/);
  assert.match(html, /<canvas data-sub-badge data-size="13"/); // porte do CustomPainter do app
  assert.match(subscriberBadgeHtml(13, { compact: false }), /width:23px;height:23px/); // 1,8 × size
});

// ── Partículas ──────────────────────────────────────────────────────────────
test('rankingParticlePoints: determinísticas, 35 brasas, dentro dos intervalos do app', () => {
  assert.equal(RANKING_PARTICLE_COUNT, 35);
  const a = rankingParticlePoints(0.5);
  const b = rankingParticlePoints(0.5);
  assert.deepEqual(a, b); // mesma semente (77) → mesmo quadro
  assert.equal(a.length, 35);
  for (const p of a) {
    assert.ok(p.x >= -0.03 && p.x <= 1.03, `x fora: ${p.x}`);
    assert.ok(p.y > 0 && p.y <= 1, `y fora: ${p.y}`);
    assert.ok(p.size >= 0.5 && p.size <= 2.1, `size fora: ${p.size}`);
    assert.ok(p.opacity >= 0.06 && p.opacity <= 0.28, `opacity fora: ${p.opacity}`);
    assert.ok(p.fire >= 0 && p.fire < 1, `fire fora: ${p.fire}`);
  }
  assert.notDeepEqual(rankingParticlePoints(0.1), rankingParticlePoints(0.4)); // o quadro muda com o tempo
});

test('startRankingParticles: função; sem canvas devolve parada sem efeito', () => {
  assert.equal(typeof startRankingParticles, 'function');
  const stop = startRankingParticles(null);
  assert.equal(typeof stop, 'function');
  stop();
});

// ── Fiação em auth-ui.js ────────────────────────────────────────────────────
test('auth-ui: /ranking tem pódio, cabeçalho com atualizar, barra de posição e partículas', () => {
  assert.match(ui, /podiumHtml\(model, null\)/);
  assert.match(ui, /podiumHtml\(model, user\.uid\)/);
  assert.match(ui, /myPositionHtml\(mine\)/);
  assert.match(ui, /data-rank-refresh/);
  assert.match(ui, /fetchPublicRanking\(\{ force: refresh \}\)/);
  assert.match(ui, /CLASSIFICAÇÃO GERAL/);
  assert.match(ui, /startRankingParticles\(/);
  assert.match(ui, /paintPetCanvases\(\$app\)/);
  assert.match(ui, /paintNameCanvases\(\$app\)/);
  assert.match(ui, /rankingRows\(model\.rest, null, 4\)/);
  assert.match(ui, /rankingRows\(model\.rest, user\.uid, 4\)/);
  assert.match(ui, /styledNameHtml\(name, parseNameStyle\(u\.nameStyle, u\)\)/);
  assert.match(ui, /petInlineHtml\(\{ level, petId: u\.equippedPetId \}\)/);
  assert.match(ui, /subscriberBadgeHtml\(13, \{ compact: false \}\)/);
  assert.match(ui, /<span class="rankrow__you">VOCÊ<\/span>/);
  assert.match(ui, /animation-delay:\$\{150 \+ rank \* 120\}ms/); // entrada escalonada do pódio
  assert.match(ui, /animation-delay:\$\{Math\.min\(i \* 40, 500\)\}ms/); // entrada escalonada da lista
});

test('ranking.js: sem dependência do Firebase no topo (só dados puros + name-style)', () => {
  assert.equal(rankingJs.includes("from './firebase.js'"), false);
  assert.match(rankingJs, /from '\.\/pets-data\.js'/);
  assert.match(rankingJs, /from '\.\/name-style\.js'/);
});

// ── CSS ─────────────────────────────────────────────────────────────────────
test('portal.css: pódio, barra de posição, partículas e pílulas', () => {
  for (const sel of ['.podium', '.podium__crown', '.podium__avatar', '.podium__rankpill', '.podium__base',
    '.rank-head', '.rank-head__trophy', '.rank-head__refresh', '.rank-listhead', '.rank-table--spaced',
    '.rankrow__name', '.rankrow__sub', '.rankrow__you', '.pet-inline', '.pet-tag', '.sub-badge',
    '.mypos', '.mypos__rank', '.mypos__who', '.rank-particles', '.rank-body']) {
    assert.ok(css.includes(sel), `falta ${sel}`);
  }
  for (const key of ['@keyframes podium-in', '@keyframes rankrow-in', '@keyframes mypos-glow',
    '@keyframes trophy-pulse', '@keyframes crown-flicker', '@keyframes champ-glow']) {
    assert.ok(css.includes(key), `falta ${key}`);
  }
  assert.match(css, /\.podium__base\{[^}]*var\(--medal\)/); // coluna na cor da medalha
  assert.match(css, /\.mypos\{[^}]*position:sticky/);
  assert.match(css, /\.rank-particles\{[^}]*position:fixed/);
});

// ── Animação dos pets ───────────────────────────────────────────────────────
test('pets.js: herói e detalhe animam (ciclo de 5 s, como o PetDisplay do app)', () => {
  assert.equal(typeof startPetAnim, 'function');
  assert.equal(typeof stopPetAnim, 'function');
  assert.match(petsJs, /PET_ANIM_MS = 5000/);
  assert.match(petsJs, /requestAnimationFrame\(loop\)/);
  assert.match(petsJs, /prefers-reduced-motion/);
  assert.match(petsJs, /startPetAnim\(\$app\)/);
  assert.match(petsJs, /host\.cleanup\.push\(stopPetAnim\)/);
  assert.match(petsJs, /\.pets__hero canvas\[data-pet-id\], \.pets__sheet canvas\[data-pet-id\]/);
  assert.match(petsJs, /draw\(0\.12\)/); // quadro inicial do app
});

test('portal.css: brilho do pet no herói e no detalhe', () => {
  assert.match(css, /\.pets__hero canvas\{[^}]*drop-shadow/);
  assert.match(css, /\.pets__sheet canvas\{[^}]*drop-shadow/);
});

// ── Selo de assinante: porte fiel do SubscriberBadge (subscriber_badge.dart) ──
import { paintSubscriberBadge } from '../../public/portal/js/subscriber-badge.js';
test('paintSubscriberBadge: desenha losango, facetas, varredura e estrela sem estourar', () => {
  const calls = [];
  const grad = { addColorStop() {} };
  const g = new Proxy({}, {
    get: (_, k) => (k === 'createLinearGradient' || k === 'createRadialGradient' ? () => grad : (...a) => { calls.push(k); }),
    set: () => true,
  });
  assert.doesNotThrow(() => paintSubscriberBadge(g, 40, 18, 0.5, 7.3));
  for (const op of ['clip', 'rect', 'moveTo', 'lineTo', 'arc', 'fill', 'stroke']) assert.ok(calls.includes(op), op);
});