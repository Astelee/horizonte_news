// Pets do portal — cópia fiel de lib/config/pet_config.dart (app Android).
// Fonte da verdade: PetCatalog.all. Cores Color(0xFFRRGGBB) viram '#RRGGBB'
// (alfa FF removido). ES module, sem dependências, sem DOM, sem Firestore.
// Qualquer mudança aqui precisa espelhar o app — não invente pets.

export const PETS = [
  { id: 'pet_01', levelRequired: 1, name: 'Raposa Aurora', description: 'Uma pequena companheira envolta em luz polar.', species: 'fox', primary: '#FF8A3D', secondary: '#FFD180', accent: '#FF6B00' },
  { id: 'pet_02', levelRequired: 2, name: 'Coruja Lunar', description: 'Olhos atentos sob um brilho azul de lua.', species: 'owl', primary: '#64B5F6', secondary: '#B3E5FC', accent: '#2979FF' },
  { id: 'pet_03', levelRequired: 3, name: 'Gato Estelar', description: 'Um felino curioso com poeira de estrelas.', species: 'cat', primary: '#AB7BFF', secondary: '#E1BEE7', accent: '#7C4DFF' },
  { id: 'pet_04', levelRequired: 4, name: 'Lobo Boreal', description: 'Guardião de uma aurora azul-esverdeada.', species: 'wolf', primary: '#26C6DA', secondary: '#B2EBF2', accent: '#00B8D4' },
  { id: 'pet_05', levelRequired: 5, name: 'Falcão Solar', description: 'Voa entre faíscas douradas.', species: 'falcon', primary: '#FFC107', secondary: '#FFF59D', accent: '#FF8F00' },
  { id: 'pet_06', levelRequired: 6, name: 'Coelho Celeste', description: 'Leve como uma nuvem e brilhante como uma estrela.', species: 'rabbit', primary: '#E0F7FA', secondary: '#80DEEA', accent: '#26A69A' },
  { id: 'pet_07', levelRequired: 7, name: 'Tigre Esmeralda', description: 'Um felino poderoso cercado por energia verde.', species: 'tiger', primary: '#66BB6A', secondary: '#C5E1A5', accent: '#00C853' },
  { id: 'pet_08', levelRequired: 8, name: 'Cervo Encantado', description: 'Chifres iluminados por partículas mágicas.', species: 'deer', primary: '#BCAAA4', secondary: '#FFE0B2', accent: '#8D6E63' },
  { id: 'pet_09', levelRequired: 9, name: 'Urso Ártico', description: 'Forte, sereno e envolto em gelo luminoso.', species: 'bear', primary: '#B0BEC5', secondary: '#ECEFF1', accent: '#90CAF9' },
  { id: 'pet_10', levelRequired: 10, name: 'Tubarão Abissal', description: 'Uma sombra azul das profundezas.', species: 'shark', primary: '#1565C0', secondary: '#81D4FA', accent: '#00E5FF' },
  { id: 'pet_11', levelRequired: 11, name: 'Golfinho Azul', description: 'Energia oceânica em movimento.', species: 'dolphin', primary: '#29B6F6', secondary: '#B3E5FC', accent: '#40C4FF' },
  { id: 'pet_12', levelRequired: 12, name: 'Dragão Rubi', description: 'Uma criatura dracônica cercada por brasas.', species: 'dragon', primary: '#E53935', secondary: '#FF8A65', accent: '#FF6D00' },
  { id: 'pet_13', levelRequired: 13, name: 'Fênix Flamejante', description: 'Renascida em fogo e luz.', species: 'phoenix', primary: '#FF5722', secondary: '#FFD54F', accent: '#FF1744' },
  { id: 'pet_14', levelRequired: 14, name: 'Unicórnio Prismático', description: 'Um brilho mágico em todas as cores.', species: 'unicorn', primary: '#E040FB', secondary: '#80D8FF', accent: '#FFEA00' },
  { id: 'pet_15', levelRequired: 15, name: 'Grifo Dourado', description: 'Guardião majestoso de energia dourada.', species: 'griffin', primary: '#FFB300', secondary: '#FFE082', accent: '#FF6F00' },
  { id: 'pet_16', levelRequired: 16, name: 'Kraken Cósmico', description: 'Tentáculos banhados por luz estelar.', species: 'kraken', primary: '#7E57C2', secondary: '#CE93D8', accent: '#00E5FF' },
  { id: 'pet_17', levelRequired: 17, name: 'Tiranossauro Ancestral', description: 'Um gigante pré-histórico reimaginado em energia.', species: 'dinosaur', primary: '#8BC34A', secondary: '#DCE775', accent: '#64DD17' },
  { id: 'pet_18', levelRequired: 18, name: 'Leão Imperial', description: 'Uma juba de luz envolve o rei dos animais.', species: 'lion', primary: '#FF9800', secondary: '#FFE082', accent: '#FFC400' },
  { id: 'pet_19', levelRequired: 19, name: 'Pantera Sombria', description: 'Elegante, silenciosa e cercada por energia violeta.', species: 'panther', primary: '#5E35B1', secondary: '#B39DDB', accent: '#E040FB' },
  { id: 'pet_20', levelRequired: 20, name: 'Águia Celestial', description: 'Asas abertas dentro de uma aurora estelar.', species: 'eagle', primary: '#42A5F5', secondary: '#E3F2FD', accent: '#FFD740' },
  { id: 'pet_21', levelRequired: 21, name: 'Pégaso Lunar', description: 'Asas luminosas de uma criatura das estrelas.', species: 'pegasus', primary: '#80CBC4', secondary: '#E0F2F1', accent: '#64FFDA' },
  { id: 'pet_22', levelRequired: 22, name: 'Serpente Astral', description: 'Uma serpente de energia que percorre o cosmos.', species: 'serpent', primary: '#26A69A', secondary: '#B2DFDB', accent: '#FFD740' },
  { id: 'pet_23', levelRequired: 23, name: 'Kitsune de Fogo', description: 'Raposa mística com caudas feitas de chamas.', species: 'kitsune', primary: '#FF7043', secondary: '#FFCC80', accent: '#FF1744' },
  { id: 'pet_24', levelRequired: 24, name: 'Guaxinim Nebuloso', description: 'Pequeno explorador cercado por uma nebulosa.', species: 'raccoon', primary: '#78909C', secondary: '#CFD8DC', accent: '#7C4DFF' },
  { id: 'pet_25', levelRequired: 25, name: 'Borboleta Astral', description: 'Asas delicadas com brilho cósmico.', species: 'butterfly', primary: '#7C4DFF', secondary: '#EA80FC', accent: '#40C4FF' },
  { id: 'pet_26', levelRequired: 26, name: 'Tartaruga Cósmica', description: 'Um pequeno mundo flutuando entre estrelas.', species: 'turtle', primary: '#26A69A', secondary: '#A5D6A7', accent: '#B2FF59' },
  { id: 'pet_27', levelRequired: 27, name: 'Corvo Arcano', description: 'Um mensageiro negro com olhos de energia.', species: 'raven', primary: '#455A64', secondary: '#B39DDB', accent: '#EA80FC' },
  { id: 'pet_28', levelRequired: 28, name: 'Mamute Ancestral', description: 'Força pré-histórica envolta em gelo e luz.', species: 'mammoth', primary: '#8D6E63', secondary: '#D7CCC8', accent: '#80DEEA' },
  { id: 'pet_29', levelRequired: 29, name: 'Cão Celestial', description: 'Um guardião luminoso que acompanha seu dono.', species: 'celestialHound', primary: '#FFB74D', secondary: '#FFF3E0', accent: '#FF6B00' },
  { id: 'pet_30', levelRequired: 30, name: 'Dragão Cósmico', description: 'Uma criatura estelar envolta em aurora e fogo.', species: 'cosmicDragon', primary: '#FF6B00', secondary: '#80D8FF', accent: '#E040FB' },
];

/** Pet por id, ou null (igual a PetCatalog.byId do app). */
export function petById(id) {
  if (!id) return null;
  for (const pet of PETS) {
    if (pet.id === id) return pet;
  }
  return null;
}

/** Pet do nível, com level travado em 1..30 (igual a PetCatalog.fallbackForLevel). */
export function fallbackForLevel(level) {
  const safe = Math.min(30, Math.max(1, Math.floor(level) || 1));
  return PETS[safe - 1];
}

/** O pet já está desbloqueado neste nível? */
export function isUnlocked(pet, level) {
  if (!pet) return false;
  return pet.levelRequired <= level;
}

/** Quantos pets estão desbloqueados neste nível. */
export function unlockedCount(level) {
  let n = 0;
  for (const pet of PETS) {
    if (pet.levelRequired <= level) n++;
  }
  return n;
}
