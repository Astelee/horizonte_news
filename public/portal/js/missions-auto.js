// Resgate AUTOMÁTICO das missões diárias, igual ao app
// (XpService._checkMissionRewards): meta batida e ainda não paga → resgata
// sozinho, em qualquer página. Quem paga e impede pagamento em dobro é o
// Worker (POST /v1/xp/mission/claim); o portal nunca escreve XP direto.
import { missionProgress } from './profile-sections.js';
import { claimMissionReward } from './xp.js';
import { showToast } from './toast.js';

// Falhou (rede, virada do dia…)? Só tenta de novo depois deste intervalo,
// no próximo snapshot do perfil (o heartbeat online gera um por minuto).
export const RETRY_MS = 30_000;

export function createMissionAutoClaimer({ claim = claimMissionReward, toast = showToast, now = Date.now } = {}) {
  const lastTry = new Map(); // uid:missão → horário da última tentativa
  const inFlight = new Set();
  return async function autoClaim(xp, uid = '') {
    const pending = missionProgress(xp).filter((m) => m.completed && !m.claimed);
    // Uma de cada vez: todas escrevem no mesmo documento.
    for (const m of pending) {
      const key = `${uid}:${m.id}`;
      if (inFlight.has(key) || now() - (lastTry.get(key) ?? -Infinity) < RETRY_MS) continue;
      inFlight.add(key);
      lastTry.set(key, now());
      try {
        const res = await claim(m.id);
        if (res?.ok && res.credited) toast(`Missão concluída: +${res.xp} XP!`);
      } catch { /* tenta de novo depois */ } finally { inFlight.delete(key); }
    }
  };
}

export const autoClaimMissions = createMissionAutoClaimer();