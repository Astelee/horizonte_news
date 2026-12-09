// Testes dos dados dos pets do portal (cópia fiel de lib/config/pet_config.dart).
// Rodar:  node --test tests/portal/pets-data.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PETS, petById, fallbackForLevel, isUnlocked, unlockedCount } from '../../public/portal/js/pets-data.js';

const HEX = /^#[0-9A-F]{6}$/;

test('30 pets, ids pet_01..pet_30 únicos e ordenados por levelRequired', () => {
  assert.equal(PETS.length, 30);
  PETS.forEach((pet, i) => {
    assert.equal(pet.id, `pet_${String(i + 1).padStart(2, '0')}`);
    assert.equal(pet.levelRequired, i + 1);
  });
  assert.equal(new Set(PETS.map((p) => p.id)).size, 30);
});

test('levelRequired 1..30 sem repetição', () => {
  assert.deepEqual(PETS.map((p) => p.levelRequired), Array.from({ length: 30 }, (_, i) => i + 1));
  assert.equal(new Set(PETS.map((p) => p.levelRequired)).size, 30);
});

test('todos com name/description/species e cores hex válidas (#RRGGBB)', () => {
  for (const pet of PETS) {
    assert.ok(typeof pet.name === 'string' && pet.name.length > 0, pet.id);
    assert.ok(typeof pet.description === 'string' && pet.description.length > 0, pet.id);
    assert.ok(typeof pet.species === 'string' && pet.species.length > 0, pet.id);
    for (const key of ['primary', 'secondary', 'accent']) {
      assert.match(pet[key], HEX, `${pet.id}.${key} = ${pet[key]}`);
    }
  }
});

test('petById: pet_30 é o Dragão Cósmico; desconhecido é null', () => {
  assert.equal(petById('pet_30').name, 'Dragão Cósmico');
  assert.equal(petById('pet_30').species, 'cosmicDragon');
  assert.equal(petById('pet_01').name, 'Raposa Aurora');
  assert.equal(petById('xx'), null);
  assert.equal(petById(''), null);
  assert.equal(petById(null), null);
  assert.equal(petById(undefined), null);
});

test('fallbackForLevel: nível 1 → pet_01, 30 → pet_30, 99 trava em pet_30', () => {
  assert.equal(fallbackForLevel(1).id, 'pet_01');
  assert.equal(fallbackForLevel(30).id, 'pet_30');
  assert.equal(fallbackForLevel(99).id, 'pet_30');
  assert.equal(fallbackForLevel(0).id, 'pet_01');
  assert.equal(fallbackForLevel(-5).id, 'pet_01');
  assert.equal(fallbackForLevel(15).id, 'pet_15');
});

test('isUnlocked/unlockedCount coerentes', () => {
  assert.equal(isUnlocked(petById('pet_01'), 1), true);
  assert.equal(isUnlocked(petById('pet_02'), 1), false);
  assert.equal(isUnlocked(petById('pet_30'), 30), true);
  assert.equal(isUnlocked(petById('pet_30'), 29), false);
  assert.equal(isUnlocked(null, 30), false);
  assert.equal(unlockedCount(1), 1);
  assert.equal(unlockedCount(5), 5);
  assert.equal(unlockedCount(30), 30);
  assert.equal(unlockedCount(0), 0);
  assert.equal(unlockedCount(99), 30);
});
