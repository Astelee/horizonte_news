// Diálogo de confirmação do portal (reusa as classes do modal de personalização
// do nome: ns-modal-*). Devolve true se confirmar. O foco inicial fica no
// Cancelar: confirmar precisa de um clique deliberado. Usado pelo perfil
// (sair), pelas Configurações (sair/excluir) e pelas ações de conta.
import { esc } from './render.js';

export function confirmDialog({ title, message, confirmLabel, danger = false }) {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'ns-modal-overlay stg-confirm';
    overlay.innerHTML = `<div class="ns-modal" role="alertdialog" aria-modal="true" aria-labelledby="cfm-title">
      <div class="ns-modal-head"><span class="ns-modal-title" id="cfm-title">${esc(title)}</span>
      <button type="button" class="ns-close" aria-label="Fechar" data-cancel>×</button></div>
      <div class="ns-modal-body"><p class="cfm-msg">${esc(message).replace(/\n/g, '<br>')}</p>
      <div class="cfm-actions"><button type="button" class="btn btn--ghost" data-cancel>Cancelar</button>
      <button type="button" class="btn${danger ? ' btn--danger' : ''}" data-confirm>${esc(confirmLabel)}</button></div></div></div>`;
    const close = (v) => { overlay.remove(); document.removeEventListener('keydown', onKey, true); resolve(v); };
    const onKey = (e) => { if (e.key === 'Escape') close(false); };
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay || e.target.closest('[data-cancel]')) close(false);
      else if (e.target.closest('[data-confirm]')) close(true);
    });
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(overlay);
    overlay.querySelector('[data-cancel].btn').focus();
  });
}