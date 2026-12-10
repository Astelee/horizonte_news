// Testes do atendimento (chat de suporte) do portal — Etapa 5, paridade site↔app.
// Espelham lib/models/support_models.dart, lib/services/support_chat_service.dart
// (sendMessage — o batch exato) e firestore.rules (validUserSend,
// validUserConvCreate, validSupportMessage).
// Rodar:  TZ=America/Fortaleza node --test tests/portal/support.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  MAX_TEXT_LENGTH, PREVIEW_LENGTH, SUPPORT_CATEGORIES,
  normalizeSearch, supportConfigFromDoc, isWithinHours,
  messageFromDoc, conversationFromDoc, cleanMessageText,
  supportProfileFields, buildSupportProfile,
  userMessageFields, userConversationFields, realizePayload,
  SUPPORT_CSS,
} from '../../public/portal/js/support.js';

const supportJs = fs.readFileSync(new URL('../../public/portal/js/support.js', import.meta.url), 'utf8');

// Datas fixas: 2026-12-07 é segunda-feira, 2026-12-12 é sábado.
const monday = (h, m = 0) => new Date(2026, 11, 7, h, m);
const saturday = (h, m = 0) => new Date(2026, 11, 12, h, m);
const ts = (date) => ({ toDate: () => date });

const profile = { userId: 'u1', userName: 'Diego', username: 'diego', photoUrl: null };

// ── Categorias ──────────────────────────────────────────────────────────────
test('SUPPORT_CATEGORIES: as 5 do app, com os mesmos rótulos', () => {
  assert.deepEqual(SUPPORT_CATEGORIES, {
    app: 'Dúvida sobre o app',
    tecnico: 'Problema técnico',
    assinatura: 'Assinatura',
    informacao: 'Enviar informação',
    anunciar: 'Anunciar',
  });
});

// ── Config pública ──────────────────────────────────────────────────────────
test('supportConfigFromDoc: doc ausente → defaults iguais a SupportPublicConfig.empty', () => {
  const expected = {
    enabled: true, welcomeMessage: '', offHoursMessage: '', hoursEnabled: false,
    startMinutes: 540, endMinutes: 1080, days: [1, 2, 3, 4, 5], hidePreviewAgent: true,
  };
  assert.deepEqual(supportConfigFromDoc(null), expected);
  assert.deepEqual(supportConfigFromDoc(undefined), expected);
  assert.deepEqual(supportConfigFromDoc({ data: () => null }), expected);
});

test('supportConfigFromDoc: doc parcial preenche só o que veio', () => {
  const cfg = supportConfigFromDoc({ enabled: false, welcomeMessage: 'Olá!' });
  assert.equal(cfg.enabled, false);
  assert.equal(cfg.welcomeMessage, 'Olá!');
  assert.equal(cfg.offHoursMessage, '');
  assert.equal(cfg.hoursEnabled, false);
  assert.equal(cfg.startMinutes, 540);
  assert.equal(cfg.endMinutes, 1080);
  assert.deepEqual(cfg.days, [1, 2, 3, 4, 5]);
  assert.equal(cfg.hidePreviewAgent, true);
});

test('supportConfigFromDoc: lê o bloco hours aninhado e filtra days inválidos', () => {
  const cfg = supportConfigFromDoc({
    data: () => ({
      enabled: true, offHoursMessage: 'Fora do horário', hidePreviewAgent: false,
      hours: { enabled: true, startMinutes: 480, endMinutes: 1020, days: [1, 2, 'x', 6, null] },
    }),
  });
  assert.equal(cfg.hoursEnabled, true);
  assert.equal(cfg.startMinutes, 480);
  assert.equal(cfg.endMinutes, 1020);
  assert.deepEqual(cfg.days, [1, 2, 6]);
  assert.equal(cfg.hidePreviewAgent, false);
  assert.equal(cfg.offHoursMessage, 'Fora do horário');
});

// ── Horário ─────────────────────────────────────────────────────────────────
test('isWithinHours: dentro, fora, fim de semana e bordas 9h/18h', () => {
  const cfg = supportConfigFromDoc({
    hours: { enabled: true, startMinutes: 540, endMinutes: 1080, days: [1, 2, 3, 4, 5] },
  });
  assert.equal(isWithinHours(monday(10, 30), cfg), true);
  assert.equal(isWithinHours(monday(8, 59), cfg), false); // antes das 9h
  assert.equal(isWithinHours(monday(9, 0), cfg), true); // borda de abertura (inclusiva)
  assert.equal(isWithinHours(monday(17, 59), cfg), true);
  assert.equal(isWithinHours(monday(18, 0), cfg), false); // borda de fechamento (exclusiva)
  assert.equal(isWithinHours(saturday(10, 30), cfg), false); // sábado fora dos dias
  assert.equal(isWithinHours(monday(0, 0), cfg), false);
});

test('isWithinHours: sem horário configurado nunca está fora do horário', () => {
  const cfg = supportConfigFromDoc(null);
  assert.equal(isWithinHours(monday(3, 0), cfg), true);
  assert.equal(isWithinHours(saturday(23, 59), cfg), true);
});

// ── Limpeza do texto ────────────────────────────────────────────────────────
test('cleanMessageText: vazio, acima do limite e trim', () => {
  assert.equal(cleanMessageText('  olá  '), 'olá');
  assert.equal(cleanMessageText('x'.repeat(MAX_TEXT_LENGTH)).length, MAX_TEXT_LENGTH);
  assert.throws(() => cleanMessageText(''), /vazia/);
  assert.throws(() => cleanMessageText('   \n\t '), /vazia/);
  assert.throws(() => cleanMessageText('x'.repeat(MAX_TEXT_LENGTH + 1)), /acima de 2000/);
  assert.equal(cleanMessageText('  ok  ', 2), 'ok');
  assert.throws(() => cleanMessageText('abc', 2), /acima de 2/);
});

// ── Payload da mensagem ─────────────────────────────────────────────────────
test('userMessageFields: conjunto exato de validSupportMessage (lado usuário)', () => {
  assert.deepEqual(userMessageFields({ uid: 'u1', text: 'oi' }), {
    senderId: 'u1', senderRole: 'user', text: 'oi', createdAt: 'serverTimestamp',
  });
});

test('userMessageFields: replyTo vai com texto cortado em 200', () => {
  const f = userMessageFields({
    uid: 'u1', text: 'resposta',
    replyTo: { id: 'm9', text: 't'.repeat(250), senderRole: 'agent' },
  });
  assert.deepEqual(f.replyTo, { id: 'm9', text: 't'.repeat(PREVIEW_LENGTH), senderRole: 'agent' });
  assert.deepEqual(Object.keys(f).sort(), ['createdAt', 'replyTo', 'senderId', 'senderRole', 'text']);
});

// ── Payload da conversa (create vs update) ──────────────────────────────────
test('userConversationFields (create): campos exatos de validUserConvCreate', () => {
  const f = userConversationFields({ profile, preview: 'oi', messageId: 'm1', category: 'app', exists: false });
  assert.deepEqual(f, {
    userId: 'u1',
    userName: 'Diego', username: 'diego', usernameLower: 'diego', searchName: 'diego', photoUrl: null,
    category: 'app',
    hidePreview: true, status: 'open', pinned: false, blocked: false, awaitingReply: true,
    unreadUser: 0, unreadAgent: 1,
    lastMessageText: 'oi', lastMessageSenderRole: 'user',
    lastMessageAt: 'serverTimestamp', lastMessageId: 'm1',
    lastActivityAt: 'serverTimestamp', lastUserSendAt: 'serverTimestamp',
    createdAt: 'serverTimestamp',
  });
  // Sem categoria informada, o campo some (a regra aceita ausente).
  const noCat = userConversationFields({ profile, preview: 'oi', messageId: 'm1', exists: false });
  assert.equal('category' in noCat, false);
  // Prévia cortada em 200.
  const long = userConversationFields({ profile, preview: 'p'.repeat(250), messageId: 'm1', exists: false });
  assert.equal(long.lastMessageText.length, PREVIEW_LENGTH);
});

test('userConversationFields (update): incremento +1 e sem campos de criação', () => {
  const f = userConversationFields({ profile, preview: 'oi', messageId: 'm2', category: 'tecnico', exists: true });
  assert.deepEqual(f.unreadAgent, { __increment: 1 });
  assert.equal(f.status, 'open');
  assert.equal(f.awaitingReply, true);
  assert.equal(f.hidePreview, true);
  assert.equal(f.category, 'tecnico');
  assert.equal(f.lastMessageId, 'm2');
  assert.equal(f.lastMessageSenderRole, 'user');
  assert.equal(f.lastUserSendAt, 'serverTimestamp');
  assert.equal('userId' in f, false);
  assert.equal('createdAt' in f, false);
  assert.equal('unreadUser' in f, false);
  assert.equal('pinned' in f, false);
  assert.equal('blocked' in f, false);
});

test('supportProfileFields: limites do app e normalização igual a SearchNormalizer', () => {
  assert.equal(normalizeSearch('João da Silva'), 'joao da silva');
  assert.equal(normalizeSearch('  ÇÃO  '), 'cao');
  const f = supportProfileFields({
    userName: 'N'.repeat(100), username: 'U'.repeat(50),
    photoUrl: `https://x/${'p'.repeat(700)}`,
  });
  assert.equal(f.userName.length, 80);
  assert.equal(f.username.length, 40);
  assert.equal(f.photoUrl, null); // > 600 → null
  assert.equal(f.usernameLower, 'u'.repeat(40));
});

test('buildSupportProfile: displayName, senão username, senão e-mail, senão Usuário', () => {
  assert.deepEqual(
    buildSupportProfile({ uid: 'u1', displayName: ' Diego ', email: 'd@x.com' }, { username: 'diego', photoUrl: 'p' }),
    { userId: 'u1', userName: 'Diego', username: 'diego', photoUrl: 'p' });
  assert.equal(buildSupportProfile({ uid: 'u1', displayName: '', email: 'ana@x.com' }, { username: 'ana' }).userName, 'ana');
  assert.equal(buildSupportProfile({ uid: 'u1', displayName: '', email: 'ana@x.com' }, {}).userName, 'ana');
  assert.equal(buildSupportProfile({ uid: 'u1', displayName: '', email: '' }, {}).userName, 'Usuário');
});

test('realizePayload: troca os marcadores pelos valores reais do SDK', () => {
  const fsM = {
    serverTimestamp: () => 'TS',
    increment: (n) => `INC(${n})`,
  };
  assert.deepEqual(
    realizePayload({ createdAt: 'serverTimestamp', unreadAgent: { __increment: 1 }, text: 'oi' }, fsM),
    { createdAt: 'TS', unreadAgent: 'INC(1)', text: 'oi' });
});

// ── Leitura dos docs ────────────────────────────────────────────────────────
test('messageFromDoc: id, remetente, texto, createdAt, replyTo e pending', () => {
  const created = new Date(2026, 11, 9, 10, 0);
  const doc = {
    id: 'm1',
    data: () => ({
      senderId: 'agent-1', senderRole: 'agent', text: 'olá',
      createdAt: ts(created),
      replyTo: { id: 'm0', text: 'minha dúvida', senderRole: 'user' },
    }),
    metadata: { hasPendingWrites: false },
  };
  assert.deepEqual(messageFromDoc(doc), {
    id: 'm1', senderId: 'agent-1', senderRole: 'agent', text: 'olá',
    createdAt: created,
    replyTo: { id: 'm0', text: 'minha dúvida', senderRole: 'user' },
    pending: false,
  });
  // Pendente (ainda sem confirmação do servidor): createdAt null + pending true.
  const pending = messageFromDoc({
    id: 'm2',
    data: () => ({ senderId: 'u1', senderRole: 'user', text: 'oi', createdAt: null }),
    metadata: { hasPendingWrites: true },
  });
  assert.equal(pending.pending, true);
  assert.equal(pending.createdAt, null);
  // replyTo inválido some; senderRole desconhecido vira 'user'.
  const odd = messageFromDoc({
    id: 'm3',
    data: () => ({ senderId: 'u1', senderRole: 'admin', text: 'x', replyTo: { id: 1 } }),
    metadata: { hasPendingWrites: false },
  });
  assert.equal(odd.replyTo, null);
  assert.equal(odd.senderRole, 'user');
});

test('conversationFromDoc: defaults do app e userClearedAt', () => {
  const cleared = new Date(2026, 11, 9, 9, 0);
  const conv = conversationFromDoc({
    id: 'u1',
    exists: () => true,
    data: () => ({ userName: 'Diego', userClearedAt: ts(cleared), unreadUser: 2, category: 'app' }),
  });
  assert.equal(conv.id, 'u1');
  assert.equal(conv.userId, 'u1');
  assert.equal(conv.status, 'open');
  assert.equal(conv.pinned, false);
  assert.equal(conv.blocked, false);
  assert.equal(conv.hidePreview, true);
  assert.equal(conv.unreadUser, 2);
  assert.equal(conv.unreadAgent, 0);
  assert.equal(conv.userClearedAt, cleared);
  assert.equal(conv.category, 'app');
  assert.equal(conversationFromDoc({ exists: () => false, data: () => ({}) }), null);
});

// ── CSS e fiação ────────────────────────────────────────────────────────────
test('SUPPORT_CSS contém os seletores principais do chat', () => {
  for (const sel of ['.sup-list', '.sup-msg', '.sup-bubble', '.sup-composer', '.sup-input',
    '.sup-send', '.sup-chip', '.sup-catbar', '.sup-note', '.sup-sheet', '.sup-clear',
    '.sup-replybar', '.sup-count', '.sup-login']) {
    assert.ok(SUPPORT_CSS.includes(sel), `falta ${sel}`);
  }
  assert.match(SUPPORT_CSS, /#FF6B00/); // laranja do app
});

test('support.js: listeners em tempo real e push de suporte no envio', () => {
  assert.match(supportJs, /onSnapshot\(/);
  assert.match(supportJs, /orderBy\('createdAt', 'asc'\)/);
  assert.match(supportJs, /includeMetadataChanges: true/);
  assert.match(supportJs, /support_conversations/);
  assert.match(supportJs, /postWorker\('\/v1\/notify\/support', \{ conversationId: uid, messageId/);
  assert.match(supportJs, /style\.id = 'support-css'/);
  assert.match(supportJs, /O atendimento está temporariamente indisponível\./);
  assert.match(supportJs, /Limpar conversa/);
});
