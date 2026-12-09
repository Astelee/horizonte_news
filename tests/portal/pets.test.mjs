// Testes da página de pets do portal (/pets).
// Rodar:  node --test tests/portal/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PETS, petById, fallbackForLevel, isUnlocked, unlockedCount } from '../../public/portal/js/pets-data.js';
import { buildPetsModel, canEquip, equipPet, equippedPetFor, levelOf, petCardHtml } from '../../public/portal/js/pets.js';

test('catálogo: 30 pets, um por nível de 1 a 30', () => {
  assert.equal(PETS.length, 30);
  assert.deepEqual(PETS.map((p) => p.levelRequired), Array.from({ length: 30 }, (_, i) => i + 1));
  for (const p of PETS) {
    assert.match(p.id, /^pet_\d{2}$/);
    assert.ok(p.name && p.description && p.species, p.id);
    for (const c of ['primary', 'secondary', 'accent']) assert.match(p[c], /^#[0-9A-Fa-f]{6}$/, `${p.id} ${c}`);
  }
  assert.equal(petById('pet_01').name, 'Raposa Aurora');
  assert.equal(petById('pet_30').name, 'Dragão Cósmico');
  assert.equal(petById('pet_99'), null);
  assert.equal(petById(null), null);
});

test('bloqueio por nível: desbloqueado = levelRequired <= nível', () => {
  assert.equal(isUnlocked(PETS[0], 1), true);
  assert.equal(isUnlocked(PETS[1], 1), false);
  assert.equal(isUnlocked(PETS[4], 5), true);
  assert.equal(isUnlocked(PETS[5], 5), false);
  assert.equal(unlockedCount(1), 1);
  assert.equal(unlockedCount(5), 5);
  assert.equal(unlockedCount(30), 30);
  const m1 = buildPetsModel({ level: 1 });
  assert.equal(m1.unlocked.length, 1);
  assert.equal(m1.locked.length, 29);
  assert.equal(m1.total, 30);
  const m30 = buildPetsModel({ level: 30 });
  assert.equal(m30.unlocked.length, 30);
  assert.equal(m30.locked.length, 0);
});

test('herói: nome, nível e contagem de desbloqueados', () => {
  const m = buildPetsModel({ level: 7 });
  assert.equal(m.hero.pet.id, 'pet_07');
  assert.equal(m.hero.level, 7);
  assert.equal(m.hero.unlockedCount, 7);
  assert.equal(m.hero.total, 30);
  assert.equal(m.unlockedCount, 7);
});

test('equipado padrão = fallback do nível (como no app)', () => {
  assert.equal(fallbackForLevel(1).id, 'pet_01');
  assert.equal(fallbackForLevel(7).id, 'pet_07');
  assert.equal(fallbackForLevel(30).id, 'pet_30');
  assert.equal(fallbackForLevel(0).id, 'pet_01'); // fora da faixa: trava no 1
  assert.equal(fallbackForLevel(99).id, 'pet_30'); // fora da faixa: trava no 30
  assert.equal(buildPetsModel({ level: 5 }).equipped.id, 'pet_05'); // sem equippedPetId
  assert.equal(buildPetsModel({ level: 5, equippedId: null }).equipped.id, 'pet_05');
  assert.equal(buildPetsModel({ level: 5, equippedId: 'pet_03' }).equipped.id, 'pet_03');
  assert.equal(buildPetsModel({ level: 5, equippedId: 'pet_99' }).equipped.id, 'pet_05'); // id inválido: fallback
  assert.equal(equippedPetFor({ level: 2, equippedId: 'pet_02' }).id, 'pet_02');
});

test('nível vem do documento XP; sem perfil, nível 1', () => {
  assert.equal(levelOf(null), 1);
  assert.equal(levelOf({}), 1);
  assert.equal(levelOf({ totalXp: 0 }), 1);
  assert.equal(levelOf({ totalXp: 50854 }), 30); // mesmo XP do teste do drawer
});

test('equipar: só desbloqueado; grava users_xp.equippedPetId', async () => {
  const calls = [];
  const save = async (uid, petId) => { calls.push([uid, petId]); };
  const pet = await equipPet({ pet: petById('pet_05'), level: 5, uid: 'U1', save });
  assert.equal(pet.id, 'pet_05');
  assert.deepEqual(calls, [['U1', 'pet_05']]);
  assert.equal(canEquip(petById('pet_05'), 5), true);
  assert.equal(canEquip(petById('pet_06'), 5), false);
});

test('equipar bloqueado não grava nada (trava client-side, como no app)', async () => {
  const calls = [];
  const save = async (uid, petId) => { calls.push([uid, petId]); };
  await assert.rejects(
    equipPet({ pet: petById('pet_06'), level: 5, uid: 'U1', save }),
    (e) => e.code === 'pet-locked');
  assert.deepEqual(calls, []);
  await assert.rejects(
    equipPet({ pet: petById('pet_06'), level: 5, uid: 'U1', save }),
    (e) => e.code === 'pet-locked');
  await assert.rejects(equipPet({ pet: null, level: 5, uid: 'U1', save }), (e) => e.code === 'pet-unknown');
  await assert.rejects(equipPet({ pet: { id: 'pet_99' }, level: 30, uid: 'U1', save }), (e) => e.code === 'pet-unknown');
  await assert.rejects(equipPet({ pet: petById('pet_01'), level: 1, uid: null, save }), (e) => e.code === 'no-user');
  assert.deepEqual(calls, []);
});

test('falha de gravação propaga o erro (quem chama não muda o estado local)', async () => {
  const save = async () => { throw new Error('permission-denied'); };
  await assert.rejects(equipPet({ pet: petById('pet_01'), level: 1, uid: 'U1', save }), /permission-denied/);
});

test('deslogado / sem perfil não quebra: cartão do perfil some', () => {
  assert.equal(petCardHtml(null), '');
  assert.equal(petCardHtml(undefined), '');
  const m = buildPetsModel({});
  assert.equal(m.level, 1);
  assert.equal(m.equipped.id, 'pet_01');
});

test('cartão do perfil: pet equipado, fallback quando não há equippedPetId, link Ver pets', () => {
  const withPet = petCardHtml({ totalXp: 0, equippedPetId: 'pet_01' });
  assert.ok(withPet.includes('Raposa Aurora'));
  assert.ok(withPet.includes('href="/pets"'));
  assert.ok(withPet.includes('Ver pets'));
  assert.ok(withPet.includes('data-pet-id="pet_01"'));
  const fallback = petCardHtml({ totalXp: 0 }); // nível 1, sem equippedPetId
  assert.ok(fallback.includes('Raposa Aurora'));
  const leveled = petCardHtml({ totalXp: 50854, equippedPetId: 'pet_30' });
  assert.ok(leveled.includes('Dragão Cósmico'));
  assert.ok(leveled.includes('Nível 30'));
});
