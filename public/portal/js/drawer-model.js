// Modelo puro do menu lateral do portal (sem DOM): monta os itens do drawer
// logado a partir de { user, xp, path }. Usado por drawer.js e pelos testes.
// Regras de mapeamento (mesma ordem do app, app_drawer.dart):
// - Check-in Diário → /check-in (tela dedicada, Etapa 5).
// - Notícias Salvas → /favoritos (só local, como no app).
// - Mais Lidas → /mais-lidas (página dedicada, Etapa 5).
// - Atendimento → /atendimento (chat de suporte, Etapa 5).
// - Fale Conosco → /contato (página institucional, como antes).
// - Configurações → /configuracoes (Etapa 5).
// - Administração omitida: o portal não tem detecção de admin nem painel admin web.
import { buildProgress } from './levels.js';
import { formatUnreadBadge } from './notifications.js';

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
  { id: 'checkin', label: 'Check-in Diário', href: '/check-in', icon: 'calendar', badge: 'streak' },
  { id: 'ranking', label: 'Ranking', href: '/ranking', icon: 'trophy' },
  { id: 'favoritos', label: 'Notícias Salvas', href: '/favoritos', icon: 'bookmark' },
  { id: 'busca', label: 'Pesquisar', href: '/busca', icon: 'search' },
  { id: 'mais-lidas', label: 'Mais Lidas', href: '/mais-lidas', icon: 'flame' },
];
const SUPPORT = [
  { id: 'atendimento', label: 'Atendimento', href: '/atendimento', icon: 'chat', badge: 'support' },
  { id: 'fale-conosco', label: 'Fale Conosco', href: '/contato', icon: 'mail' },
  { id: 'configuracoes', label: 'Configurações', href: '/configuracoes', icon: 'gear' },
];

export function buildDrawerModel({ user = null, xp = null, path = '/', supportUnread = 0 } = {}) {
  const loggedIn = !!user;
  const current = normPath(path);
  // Sem documento de XP (ou sem totalXp/nível nele), não há selos (nunca inventar nível/sequência).
  const hasXp = loggedIn && xp && typeof xp === 'object' && ('totalXp' in xp || 'level' in xp);
  const level = hasXp ? buildProgress(xp).level : null;
  const streak = loggedIn && xp ? Math.max(0, Math.trunc(Number(xp.checkinStreak) || 0)) : 0;
  const levelBadge = level === null ? null : `Nv. ${level}`;
  const streakBadge = streak > 0 ? `🔥 ${streak}` : null;
  // Selo do atendimento: mensagens não lidas do suporte (99+, some em 0).
  const supportBadge = formatUnreadBadge(supportUnread) || null;

  const sections = [];
  if (loggedIn) {
    let activeTaken = false;
    const withActive = (items) => items.map((it) => {
      const active = !activeTaken && it.href === current;
      if (active) activeTaken = true;
      return { ...it, active, badgeText: it.badge === 'level' ? levelBadge : it.badge === 'streak' ? streakBadge : it.badge === 'support' ? supportBadge : null };
    });
    sections.push({ title: 'Menu Principal', items: withActive(MAIN) });
    sections.push({ title: 'Suporte', items: withActive(SUPPORT) });
  }
  const activeItem = sections.flatMap((s) => s.items).find((it) => it.active) || null;
  return { loggedIn, level, levelBadge, streak, streakBadge, supportBadge, sections, activeId: activeItem ? activeItem.id : null };
}
