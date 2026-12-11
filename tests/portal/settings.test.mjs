// Testes das Configurações do portal (Etapa 5 — paridade site↔app).
// Rodar:  TZ=America/Fortaleza node --test tests/portal/settings.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  SETTINGS_VERSION,
  getSettings, setDataSaver, setAutoplay, autoplayLabel,
  dataSaverEnabled, autoplayPref, storageUsage, formatCacheSize, clearCache,
  SETTINGS_CSS, mountSettingsPage,
} from '../../public/portal/js/settings.js';

const settingsJs = fs.readFileSync(new URL('../../public/portal/js/settings.js', import.meta.url), 'utf8');

// Storage falso (interface Web Storage: getItem/setItem/removeItem/key/length).
class FakeStorage {
  constructor(entries = {}) { this.map = new Map(Object.entries(entries)); }
  get length() { return this.map.size; }
  key(i) { return [...this.map.keys()][i] ?? null; }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k, v) { this.map.set(k, String(v)); }
  removeItem(k) { this.map.delete(k); }
}

// ── Preferências ────────────────────────────────────────────────────────────
test('getSettings: padrão do app (economia desligada, autoplay só Wi-Fi)', () => {
  assert.deepEqual(getSettings(new FakeStorage()), { dataSaver: false, autoplay: 'wifi' });
  assert.deepEqual(getSettings(null), { dataSaver: false, autoplay: 'wifi' });
  assert.equal(dataSaverEnabled(new FakeStorage()), false);
  assert.equal(autoplayPref(new FakeStorage()), 'wifi');
});

test('prefs round-trip: economia de dados e autoplay persistem', () => {
  const s = new FakeStorage();
  assert.equal(setDataSaver(s, true), true);
  assert.equal(setAutoplay(s, 'never'), 'never');
  assert.deepEqual(getSettings(s), { dataSaver: true, autoplay: 'never' });
  assert.equal(dataSaverEnabled(s), true);
  assert.equal(autoplayPref(s), 'never');
  assert.equal(s.getItem('hn:data_saver'), '1');
  assert.equal(s.getItem('hn:autoplay'), 'never');
  assert.equal(setDataSaver(s, false), false);
  assert.equal(setAutoplay(s, 'always'), 'always');
  assert.deepEqual(getSettings(s), { dataSaver: false, autoplay: 'always' });
  assert.equal(s.getItem('hn:data_saver'), '0');
});

test('setAutoplay: valor inválido mantém o atual e não grava', () => {
  const s = new FakeStorage({ 'hn:autoplay': 'wifi' });
  assert.equal(setAutoplay(s, 'bogus'), 'wifi');
  assert.equal(setAutoplay(s, ''), 'wifi');
  assert.equal(setAutoplay(s, null), 'wifi');
  assert.equal(s.getItem('hn:autoplay'), 'wifi');
  assert.deepEqual(getSettings(s), { dataSaver: false, autoplay: 'wifi' });
  // Valor inválido já gravado (ex.: versão antiga) volta ao padrão.
  assert.deepEqual(getSettings(new FakeStorage({ 'hn:autoplay': '4g' })), { dataSaver: false, autoplay: 'wifi' });
});

test('autoplayLabel: rótulos iguais aos do app', () => {
  assert.equal(autoplayLabel('always'), 'Sempre');
  assert.equal(autoplayLabel('wifi'), 'Somente Wi-Fi');
  assert.equal(autoplayLabel('never'), 'Nunca');
  assert.equal(autoplayLabel('bogus'), 'Somente Wi-Fi');
  assert.equal(autoplayLabel(undefined), 'Somente Wi-Fi');
});

// ── Uso de armazenamento ────────────────────────────────────────────────────
test('storageUsage: soma só as chaves hn:* (chave + valor, em bytes)', () => {
  const s = new FakeStorage({
    'hn:feed:': 'x'.repeat(100),
    'hn:mostread:6': 'y'.repeat(50),
    'outra-chave': 'z'.repeat(1000),
    'hn:favorites': '[]',
  });
  // 'hn:feed:' (8) + 100 + 'hn:mostread:6' (13) + 50 + 'hn:favorites' (12) + 2 = 185
  assert.equal(storageUsage(s), 8 + 100 + 13 + 50 + 12 + 2);
  assert.equal(storageUsage(new FakeStorage({ 'nada-hn': 'abc' })), 0);
  assert.equal(storageUsage(new FakeStorage()), 0);
});

test('formatCacheSize: pt-BR (B, KB com 1 decimal, MB)', () => {
  assert.equal(formatCacheSize(0), '0 B');
  assert.equal(formatCacheSize(512), '512 B');
  assert.equal(formatCacheSize(1023), '1.023 B');
  assert.equal(formatCacheSize(1536), '1,5 KB');
  assert.equal(formatCacheSize(10240), '10 KB');
  assert.equal(formatCacheSize(2 * 1024 * 1024), '2 MB');
  assert.equal(formatCacheSize(-5), '0 B');
});

test('clearCache: apaga só as hn:* do sessionStorage, nunca o localStorage', () => {
  const session = new FakeStorage({
    'hn:feed:': '{}', 'hn:mostread:6': '[]', 'hn:viewed:abc': '1', 'outra': 'x',
  });
  const local = new FakeStorage({ 'hn:favorites': '["a"]', 'hn:auth': '1', 'hn:data_saver': '1' });
  assert.equal(clearCache(session), 3);
  assert.equal(session.getItem('hn:feed:'), null);
  assert.equal(session.getItem('hn:mostread:6'), null);
  assert.equal(session.getItem('hn:viewed:abc'), null);
  assert.equal(session.getItem('outra'), 'x'); // chave sem prefixo fica
  assert.equal(storageUsage(session), 0); // nada hn:* restou na sessão
  assert.equal(local.getItem('hn:favorites'), '["a"]');
  assert.equal(local.getItem('hn:auth'), '1');
  assert.equal(local.getItem('hn:data_saver'), '1');
});

// ── Fiação (fonte) ──────────────────────────────────────────────────────────
test('settings.js: interruptor REAL de push web (OneSignal); sem texto "só pelo app"', () => {
  assert.match(settingsJs, /Notificações neste navegador/);
  assert.match(settingsJs, /id="stg-push"[^>]*role="switch"/);
  assert.match(settingsJs, /onesignal-web\.js/);
  assert.match(settingsJs, /requestPushPermission/);
  assert.match(settingsJs, /setPushOptIn/);
  assert.match(settingsJs, /pushStateFrom/);
  assert.equal(settingsJs.includes('O portal não envia notificações'), false);
  assert.equal(settingsJs.includes('Os alertas de notícias chegam pelo aplicativo'), false);
  // Agora são 3 switches: economia de dados + push web + som ambiente.
  assert.match(settingsJs, /id="stg-datasaver"[^>]*role="switch"/);
  assert.equal((settingsJs.match(/role="switch"/g) || []).length, 3);
  assert.match(settingsJs, /Baixar o app/);
  assert.match(settingsJs, /CONFIG\.playStoreUrl/);
});

test('settings.js: Conta só logado, com os editores de verdade (account-settings.js)', () => {
  const acc = fs.readFileSync(new URL('../../public/portal/js/account-settings.js', import.meta.url), 'utf8');
  assert.match(settingsJs, /accountSectionsHtml\(\{ user \}\)/);
  assert.match(settingsJs, /bindAccountSettings/);
  assert.match(acc, /Editar nome/);
  assert.match(acc, /Editar ID/);
  assert.match(acc, /Mostrar minha idade/);
  assert.match(acc, /Confirme seu e-mail/);
  assert.match(acc, /CHECK-IN DIÁRIO/);
  assert.match(acc, /acc-name-form/);
  assert.match(acc, /acc-username-form/);
  assert.equal(settingsJs.includes("href: '/perfil'"), false);
  assert.match(settingsJs, /Sair da conta/);
  assert.match(settingsJs, /accountDeleteRowHtml/);
  assert.match(acc, /Excluir minha conta/);
  assert.match(settingsJs, /F\.logout\(\)/);
  assert.match(settingsJs, /Sair da conta\?/); // confirmação, como o perfil
  assert.match(settingsJs, /Entre para gerenciar sua conta/);
});

test('settings.js: Dados e Sobre públicos; versão 1.0.1; Termos e Privacidade', () => {
  assert.equal(SETTINGS_VERSION, '1.0.1');
  assert.match(settingsJs, /Economia de dados/);
  assert.match(settingsJs, /Reduz qualidade de imagens/);
  assert.match(settingsJs, /Reprodução automática/);
  assert.match(settingsJs, /Limpar dados em cache/);
  assert.match(settingsJs, /em cache/);
  assert.match(settingsJs, /href: '\/termos'/);
  assert.match(settingsJs, /href: '\/privacidade'/);
  assert.match(settingsJs, /SETTINGS_VERSION/);
  // Limpar cache nunca mexe no localStorage.
  assert.equal(/clearCache[\s\S]*?localStorage\.removeItem/.test(settingsJs), false);
});

test('settings.js: CSS exportado e injetado com id settings-css; mount devolve cleanup', () => {
  assert.equal(typeof SETTINGS_CSS, 'string');
  assert.match(SETTINGS_CSS, /\.stg__switch/);
  assert.match(SETTINGS_CSS, /\.stg__row/);
  assert.match(settingsJs, /style\.id = 'settings-css'/);
  assert.match(settingsJs, /getElementById\('settings-css'\)/);
  assert.equal(typeof mountSettingsPage, 'function');
});

test('settings.js: interruptor de Música ambiente (mudo persistido, novo do portal)', () => {
  assert.match(settingsJs, /Música ambiente/);
  assert.match(settingsJs, /Toca no perfil e no ranking/);
  assert.match(settingsJs, /id="stg-sound"[^>]*role="switch"/);
  assert.match(settingsJs, /soundEnabled\(store\)/);
  assert.match(settingsJs, /setSoundEnabled\(store, e\.target\.checked\)/);
  assert.match(settingsJs, /from '\.\/sound\.js'/);
  // Agora são 3 switches: economia de dados + push web + som.
  assert.equal((settingsJs.match(/role="switch"/g) || []).length, 3);
});