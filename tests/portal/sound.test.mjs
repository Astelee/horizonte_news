// Testes das músicas ambiente do portal (item 7 — paridade site↔app).
// Cobre o mudo persistido, o gate de Economia de dados (nem baixa o MP3),
// o loop/volume, a pausa com a aba oculta, o retry após autoplay bloqueado
// e a faixa compartilhada (uma por vez). Áudio falso, sem rede.
// Rodar:  TZ=America/Fortaleza node --test tests/portal/sound.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SOUND_ENABLED_KEY, SOUND_VOLUME, SOUND_TRACKS,
  soundEnabled, setSoundEnabled, createSoundPlayer, playSoundTrack, stopSoundTrack,
} from '../../public/portal/js/sound.js';

class FakeStorage {
  constructor(seed = {}) { this.map = new Map(Object.entries(seed)); }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k, v) { this.map.set(k, String(v)); }
}

class FakeAudio {
  static instances = [];
  static reset() { FakeAudio.instances = []; }
  constructor(src) {
    this.src = src;
    this.loop = false;
    this.volume = 1;
    this.preload = 'none';
    this.paused = true;
    this.playCalls = 0;
    this.pauseCalls = 0;
    this.rejectNext = false;
    FakeAudio.instances.push(this);
  }
  play() {
    this.playCalls++;
    if (this.rejectNext) { this.rejectNext = false; return Promise.reject(new Error('NotAllowedError')); }
    this.paused = false;
    return Promise.resolve();
  }
  pause() { this.pauseCalls++; this.paused = true; }
}

function fakeDoc() {
  const doc = {
    hidden: false,
    listeners: {},
    addEventListener(t, fn) { (doc.listeners[t] ||= []).push(fn); },
    removeEventListener(t, fn) { doc.listeners[t] = (doc.listeners[t] || []).filter((f) => f !== fn); },
    fire(t, e = {}) { for (const fn of [...(doc.listeners[t] || [])]) fn(e); },
  };
  return doc;
}
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const playerEnv = (over = {}) => ({
  AudioCtor: FakeAudio,
  doc: fakeDoc(),
  storage: new FakeStorage(),
  dataSaver: () => false,
  ...over,
});

test('constantes: volume 0.4 e as duas faixas do app, mesma origem', () => {
  assert.equal(SOUND_VOLUME, 0.4);
  assert.equal(SOUND_TRACKS.ambient, '/portal/sounds/ambient.mp3');
  assert.equal(SOUND_TRACKS.ranking, '/portal/sounds/ranking.mp3');
});

test('soundEnabled/setSoundEnabled: padrão ligado; persiste 1/0', () => {
  const s = new FakeStorage();
  assert.equal(soundEnabled(s), true);
  assert.equal(soundEnabled(null), true);
  assert.equal(setSoundEnabled(s, false), false);
  assert.equal(s.getItem(SOUND_ENABLED_KEY), '0');
  assert.equal(soundEnabled(s), false);
  assert.equal(setSoundEnabled(s, true), true);
  assert.equal(s.getItem(SOUND_ENABLED_KEY), '1');
  assert.equal(soundEnabled(new FakeStorage({ [SOUND_ENABLED_KEY]: 'x' })), false);
});

test('play: cria o Audio com loop + volume 0.4 e toca; stop pausa', () => {
  FakeAudio.reset();
  const env = playerEnv();
  const p = createSoundPlayer(env);
  assert.equal(p.play('ambient'), true);
  assert.equal(FakeAudio.instances.length, 1);
  const a = FakeAudio.instances[0];
  assert.equal(a.src, '/portal/sounds/ambient.mp3');
  assert.equal(a.loop, true);
  assert.equal(a.volume, 0.4);
  assert.equal(a.preload, 'auto');
  assert.equal(a.playCalls, 1);
  assert.equal(p.isPlaying(), true);
  assert.equal(p.track, 'ambient');
  p.stop();
  assert.equal(a.pauseCalls, 1);
  assert.equal(p.isPlaying(), false);
  assert.equal(p.track, null);
  p.destroy();
});

test('play: faixa desconhecida não toca nem cria Audio', () => {
  FakeAudio.reset();
  const p = createSoundPlayer(playerEnv());
  assert.equal(p.play('inexistente'), false);
  assert.equal(FakeAudio.instances.length, 0);
  p.destroy();
});

test('play: com Economia de dados ligada, o MP3 NEM É BAIXADO (sem Audio)', () => {
  FakeAudio.reset();
  const p = createSoundPlayer(playerEnv({ dataSaver: () => true }));
  assert.equal(p.play('ambient'), false);
  assert.equal(FakeAudio.instances.length, 0);
  p.destroy();
});

test('play: mudo não baixa o MP3; ligar de novo volta a tocar', () => {
  FakeAudio.reset();
  const storage = new FakeStorage({ [SOUND_ENABLED_KEY]: '0' });
  const p = createSoundPlayer(playerEnv({ storage }));
  assert.equal(p.play('ambient'), false);
  assert.equal(FakeAudio.instances.length, 0);
  setSoundEnabled(storage, true);
  assert.equal(p.play('ambient'), true);
  assert.equal(FakeAudio.instances.length, 1);
  p.destroy();
});

test('play: tocar a mesma faixa de novo não cria outro Audio', () => {
  FakeAudio.reset();
  const p = createSoundPlayer(playerEnv());
  assert.equal(p.play('ranking'), true);
  assert.equal(p.play('ranking'), true);
  assert.equal(FakeAudio.instances.length, 1);
  assert.equal(FakeAudio.instances[0].playCalls, 2);
  p.destroy();
});

test('play rejeitado (autoplay sem gesto): sem erro não tratado; retoma no primeiro toque', async () => {
  FakeAudio.reset();
  const doc = fakeDoc();
  const p = createSoundPlayer(playerEnv({ doc }));
  assert.equal(p.play('ambient'), true);
  const a = FakeAudio.instances[0];
  a.rejectNext = true;
  // Segunda tentativa de play (ex.: aba voltou a ficar visível) rejeita.
  p.play('ambient');
  await tick();
  assert.ok((doc.listeners.pointerdown || []).length >= 1, 'retry registrado no pointerdown');
  assert.ok((doc.listeners.click || []).length >= 1, 'retry registrado no click');
  doc.fire('pointerdown');
  await tick();
  assert.equal(a.playCalls, 3); // play inicial + rejeitado + retry
  assert.equal(p.isPlaying(), true);
  p.destroy();
});

test('visibilitychange: aba oculta pausa; visível retoma', async () => {
  FakeAudio.reset();
  const doc = fakeDoc();
  const p = createSoundPlayer(playerEnv({ doc }));
  p.play('ambient');
  const a = FakeAudio.instances[0];
  doc.hidden = true;
  doc.fire('visibilitychange');
  assert.equal(a.pauseCalls, 1);
  doc.hidden = false;
  doc.fire('visibilitychange');
  await tick();
  assert.equal(a.playCalls, 2);
  p.destroy();
  assert.equal((doc.listeners.visibilitychange || []).length, 0);
});

test('playSoundTrack: uma faixa por vez; trocar para a anterior; stop idempotente', () => {
  FakeAudio.reset();
  stopSoundTrack();
  const env = playerEnv();
  const stopAmbient = playSoundTrack('ambient', env);
  assert.equal(FakeAudio.instances.length, 1);
  assert.equal(FakeAudio.instances[0].src, '/portal/sounds/ambient.mp3');
  const stopRanking = playSoundTrack('ranking', env);
  assert.equal(FakeAudio.instances.length, 2);
  assert.equal(FakeAudio.instances[0].pauseCalls, 1); // ambient parou
  assert.equal(FakeAudio.instances[1].src, '/portal/sounds/ranking.mp3');
  stopAmbient(); // stop velho não mata a faixa nova
  assert.equal(FakeAudio.instances[1].pauseCalls, 0);
  stopRanking();
  assert.equal(FakeAudio.instances[1].pauseCalls, 1);
  stopRanking(); // idempotente
  assert.equal(FakeAudio.instances[1].pauseCalls, 1);
  stopSoundTrack();
});

test('playSoundTrack: com o gate ligado não cria player nem quebra o stop', () => {
  FakeAudio.reset();
  stopSoundTrack();
  const stop = playSoundTrack('ambient', playerEnv({ dataSaver: () => true }));
  assert.equal(FakeAudio.instances.length, 0);
  assert.doesNotThrow(() => stop());
  stopSoundTrack();
});
