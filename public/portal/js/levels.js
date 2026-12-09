// Níveis, títulos, curva de XP e especificação das auras — espelho EXATO do app
// (lib/services/xp_service.dart, lib/config/badge_config.dart, lib/widgets/level_aura.dart).
// Se o app mudar essas regras, atualize este arquivo junto.

export const MAX_LEVEL = 30;

export const LEVEL_TITLES = [
  'Visitante',
  'Leitor Iniciante',
  'Leitor Curioso',
  'Acompanhante',
  'Seguidor Assíduo',
  'Entusiasta',
  'Explorador',
  'Investigador',
  'Super Leitor',
  'Fã da Informação',
  'Membro Destaque',
  'Analista Júnior',
  'Analista',
  'Correspondente',
  'Cronista',
  'Editor Amador',
  'Guardião das Notícias',
  'Vanguarda',
  'Mestre da Informação',
  'Sentinela',
  'Visionário',
  'Oráculo',
  'Fenômeno',
  'Lendário Absoluto',
  'Mítico',
  'Ícone do Horizonte',
  'Chama Suprema',
  'Elite Flamejante',
  'Elite Radiante',
  'Horizonte Supremo',
];

export const RARITY_LABELS = ['Comum', 'Incomum', 'Raro', 'Especial', 'Épico', 'Heroico', 'Lendário', 'Mítico', 'Supremo', 'Horizonte Elite'];

/** Faixa de raridade (0..9) — 3 níveis por faixa. */
export function rarityIndex(level) {
  if (level >= 28) return 9;
  if (level >= 25) return 8;
  if (level >= 22) return 7;
  if (level >= 19) return 6;
  if (level >= 16) return 5;
  if (level >= 13) return 4;
  if (level >= 10) return 3;
  if (level >= 7) return 2;
  if (level >= 4) return 1;
  return 0;
}
export const rarityLabel = (level) => RARITY_LABELS[rarityIndex(level)];

export const clampLevel = (n) => Math.min(MAX_LEVEL, Math.max(1, Math.trunc(Number(n) || 1)));
export const levelTitle = (level) => LEVEL_TITLES[clampLevel(level) - 1];

export function xpRequiredForLevel(level) {
  if (level <= 1) return 0;
  const capped = level > MAX_LEVEL ? MAX_LEVEL : level;
  return Math.round(35 * Math.pow(capped - 1, 2.15));
}

export function levelFromXp(totalXp) {
  let level = 1;
  while (level < MAX_LEVEL && xpRequiredForLevel(level + 1) <= totalXp) level++;
  return level;
}

/** Dados de progressão a partir do documento users_xp (respeita override de admin, como o app). */
export function buildProgress(doc = {}) {
  const totalXp = Math.max(0, Math.trunc(Number(doc.totalXp) || 0));
  const override = doc.adminOverrideActive === true && Number.isFinite(Number(doc.adminOverrideLevel))
    ? Number(doc.adminOverrideLevel) : null;
  const level = clampLevel(override ?? levelFromXp(totalXp));
  const atThis = xpRequiredForLevel(level);
  const atNext = xpRequiredForLevel(level + 1);
  const inLevel = totalXp - atThis;
  const forNext = level >= MAX_LEVEL ? 0 : atNext - atThis;
  const progress = forNext > 0 ? Math.min(1, Math.max(0, inLevel / forNext)) : 1;
  return { totalXp, level, xpInLevel: inLevel, xpForNext: forNext, progress, maxed: level >= MAX_LEVEL };
}

// ── Cores e gradientes por nível (app: BadgeConfig._colors/_gradients) ────
// Uma cor sólida por nível, sem repetição — azuis frios no início, verdes,
// dourados, róseos, roxos, até fogo e branco-dourado no topo.
export const LEVEL_COLORS = [
  '#90A4AE', '#64B5F6', '#42A5F5', '#29B6F6', '#26C6DA',
  '#00BFA5', '#66BB6A', '#9CCC65', '#D4E157', '#FFD700',
  '#FFCA28', '#FFA726', '#FF8A65', '#FF7043', '#EC407A',
  '#F06292', '#BA68C8', '#9575CD', '#7E57C2', '#5C6BC0',
  '#00E5FF', '#E040FB', '#D500F9', '#7C4DFF', '#FF1744',
  '#FF3D00', '#FF6D00', '#FFC400', '#FFD54F', '#FFF176',
];

export const LEVEL_GRADIENTS = [
  ['#546E7A', '#90A4AE'], ['#1976D2', '#64B5F6'], ['#1565C0', '#42A5F5'],
  ['#0277BD', '#29B6F6'], ['#00838F', '#26C6DA'], ['#00695C', '#00BFA5'],
  ['#2E7D32', '#66BB6A'], ['#558B2F', '#9CCC65'], ['#9E9D24', '#D4E157'],
  ['#B8860B', '#FFD700'], ['#F57F17', '#FFCA28'], ['#E65100', '#FFA726'],
  ['#D84315', '#FF8A65'], ['#BF360C', '#FF7043'], ['#880E4F', '#EC407A'],
  ['#AD1457', '#F06292'], ['#6A1B9A', '#BA68C8'], ['#512DA8', '#9575CD'],
  ['#4527A0', '#7E57C2'], ['#283593', '#5C6BC0'], ['#006064', '#00E5FF'],
  ['#6A1B9A', '#E040FB'], ['#4A148C', '#D500F9'], ['#311B92', '#7C4DFF'],
  ['#B71C1C', '#FF1744'], ['#BF360C', '#FF3D00'], ['#E65100', '#FF6D00'],
  ['#E65100', '#FFC400'], ['#FF6D00', '#FFD54F'], ['#FF3D00', '#FFF176'],
];

export const levelColor = (level) => LEVEL_COLORS[clampLevel(level) - 1];
export const levelGradient = (level) => LEVEL_GRADIENTS[clampLevel(level) - 1];

/** O que o PRÓXIMO nível desbloqueia — cópia exata de
 *  BadgeConfig.nextLevelUnlock(currentLevel). Devolve null no nível máximo. */
export function nextLevelUnlock(currentLevel) {
  if (currentLevel >= MAX_LEVEL) return null;
  const next = currentLevel + 1;
  if (next <= 2) return 'Cor de nível personalizada';
  if (next <= 3) return 'Nova tag exclusiva';
  if (next <= 4) return 'Primeiras partículas no avatar';
  if (next <= 6) return 'Moldura animada + tag Incomum';
  if (next <= 7) return 'Anel giratório na moldura';
  if (next <= 9) return 'Mais partículas orbitais + tag Rara';
  if (next <= 10) return '🏆 Glow intenso + brilho dourado';
  if (next <= 12) return 'Tag ESPECIAL + espessura extra no anel';
  if (next <= 15) return 'Efeitos de partículas avançados + tag ÉPICA';
  if (next <= 18) return 'Pulso no avatar + tag HEROICA';
  if (next <= 21) return 'Halo cósmico + estrelas orbitais + tag LENDÁRIA';
  if (next <= 24) return 'Aura 360° dinâmica + tag MÍTICA';
  if (next <= 27) return '✨ Marca exclusiva SUPREMA + partículas máximas';
  return 'Título máximo de Horizonte Elite';
}

// [extensão (fração do avatar, por lado), [cor1, cor2, cor3], tier dentro da faixa (0..2)]
export const AURA_SPECS = [
  [0.14, ['#78909C', '#64B5F6', '#CFD8DC'], 0],
  [0.16, ['#90A4AE', '#64B5F6', '#E1F5FE'], 1],
  [0.18, ['#B0BEC5', '#81D4FA', '#E3F2FD'], 2],
  [0.19, ['#0288D1', '#26C6DA', '#00897B'], 0],
  [0.21, ['#29B6F6', '#26C6DA', '#00BFA5'], 1],
  [0.23, ['#4FC3F7', '#4DD0E1', '#1DE9B6'], 2],
  [0.24, ['#558B2F', '#8BC34A', '#AFB42B'], 0],
  [0.26, ['#66BB6A', '#9CCC65', '#D4E157'], 1],
  [0.28, ['#81C784', '#AED581', '#DCE775'], 2],
  [0.28, ['#B8860B', '#FFC107', '#FF9800'], 0],
  [0.30, ['#FFD700', '#FFCA28', '#FFA726'], 1],
  [0.32, ['#FFE082', '#FFD54F', '#FFB74D'], 2],
  [0.31, ['#E64A19', '#D81B60', '#FF9800'], 0],
  [0.33, ['#FF7043', '#EC407A', '#FFA726'], 1],
  [0.35, ['#FF8A65', '#F06292', '#FFB74D'], 2],
  [0.33, ['#EC407A', '#AB47BC', '#7E57C2'], 0],
  [0.35, ['#F06292', '#BA68C8', '#9575CD'], 1],
  [0.37, ['#F48FB1', '#CE93D8', '#B39DDB'], 2],
  [0.36, ['#673AB7', '#5C6BC0', '#00B8D4'], 0],
  [0.38, ['#7E57C2', '#5C6BC0', '#00E5FF'], 1],
  [0.40, ['#9575CD', '#7986CB', '#18FFFF'], 2],
  [0.39, ['#AB00D6', '#00B8D4', '#C51162'], 0],
  [0.41, ['#E040FB', '#00E5FF', '#D500F9'], 1],
  [0.43, ['#EA80FC', '#84FFFF', '#FF4081'], 2],
  [0.42, ['#D50000', '#FF3D00', '#FFAB00'], 0],
  [0.44, ['#FF1744', '#FF3D00', '#FFC400'], 1],
  [0.46, ['#FF5252', '#FF6E40', '#FFD740'], 2],
  [0.46, ['#FFEB3B', '#FFB300', '#FF6D00'], 0],
  [0.48, ['#FFF176', '#FFC400', '#FF6D00'], 1],
  [0.50, ['#FFFDE7', '#FFE57F', '#FF9E40'], 2],
];