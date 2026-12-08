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