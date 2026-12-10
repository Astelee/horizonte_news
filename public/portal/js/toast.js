// Toast compartilhado do portal — um único elemento .hn-toast no <body>.
// Mesmo visual do toast de comentários (.cm-toast): o CSS é compartilhado
// (portal.css define .cm-toast e .hn-toast juntos) e este módulo é o único
// dono do elemento — nada de duplicar a lógica em cada tela.
// Módulo ES puro (sem DOM global na importação): o documento só é tocado
// dentro de showToast, e pode ser injetado (testes).
export function showToast(message, doc = globalThis.document) {
  if (!message || !doc || typeof doc.querySelector !== 'function' || typeof doc.createElement !== 'function') return false;
  let el = doc.querySelector('.hn-toast');
  if (!el) {
    el = doc.createElement('div');
    el.className = 'hn-toast';
    el.setAttribute('role', 'status');
    doc.body.appendChild(el);
  }
  el.textContent = message;
  el.classList.add('hn-toast--show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('hn-toast--show'), 4000);
  return true;
}
