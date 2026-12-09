// Modelo puro do menu lateral do portal (sem DOM): monta os itens do drawer
// logado a partir de { user, xp, path }. Usado por drawer.js e pelos testes.
// Regras de mapeamento (não há páginas novas no portal):
// - Check-in Diário → /perfil (é onde fica o check-in no portal).
// - Mais Lidas → / (a home mostra "Mais acessadas").
// - Fale Conosco foi omitido: duplicaria Atendimento, que já aponta para /contato.
// - Configurações omitida: o portal não tem página de configurações; a conta é gerenciada em /perfil.
// - Pet → /pets (existe no portal desde a etapa "Pets no portal").
// - Notícias Salvas omitida: não existe no portal (o drawer mantém "Baixar o app").
// - Administração omitida: o portal não tem detecção de admin nem painel admin web.
import { buildProgress } from './levels.js';

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const normPath = (p) => {
  const path = String(p || '/').split('?')[0].split('#')[0].replace(/\/+$/, '');
  return path === '' ? '/' : path;
};

// Ícones: nomes usados só como identificador (o SVG vive no HTML de index.html).
const MAIN = [
  { id: 'inicio', label: 'Início', href: '/', icon: 'home' },
  { id: 'perfil', label: 'Meu Perfil', href: '/perfil', icon: 'user', badge: 'level' },
  { id: 'pet', label: 'Pet', href: '/pets', icon: 'paw' },
  { id: 'checkin', label: 'Check-in Diário', href: '/perfil', icon: 'calendar', badge: 'streak' },
  { id: 'ranking', label: 'Ranking', href: '/ranking', icon: 'trophy' },
  { id: 'busca', label: 'Pesquisar', href: '/busca', icon: 'search' },
  { id: 'mais-lidas', label: 'Mais Lidas', href: '/', icon: 'flame' },
];
const SUPPORT = [
  { id: 'atendimento', label: 'Atendimento', href: '/contato', icon: 'chat' },
];

export function buildDrawerModel({ user = null, xp = null, path = '/' } = {}) {
  const loggedIn = !!user;
  const current = normPath(path);
  // Sem documento de XP (ou sem totalXp/nível nele), não há selos (nunca inventar nível/sequência).
  const hasXp = loggedIn && xp && typeof xp === 'object' && ('totalXp' in xp || 'level' in xp);
  const level = hasXp ? buildProgress(xp).level : null;
  const streak = loggedIn && xp ? Math.max(0, Math.trunc(Number(xp.checkinStreak) || 0)) : 0;
  const levelBadge = level === null ? null : `Nv. ${level}`;
  const streakBadge = streak > 0 ? `🔥 ${streak}` : null;

  const sections = [];
  if (loggedIn) {
    let activeTaken = false;
    const withActive = (items) => items.map((it) => {
      const active = !activeTaken && it.href === current;
      if (active) activeTaken = true;
      return { ...it, active, badgeText: it.badge === 'level' ? levelBadge : it.badge === 'streak' ? streakBadge : null };
    });
    sections.push({ title: 'Menu Principal', items: withActive(MAIN) });
    sections.push({ title: 'Suporte', items: withActive(SUPPORT) });
  }
  const activeItem = sections.flatMap((s) => s.items).find((it) => it.active) || null;
  return { loggedIn, level, levelBadge, streak, streakBadge, sections, activeId: activeItem ? activeItem.id : null };
}
