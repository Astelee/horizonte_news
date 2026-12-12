// Toast compartilhado do portal — um único elemento .hn-toast no <body>.
// Avisos que chegam juntos entram numa FILA: aparece um de cada vez, sem
// sobrepor nem apagar o anterior.
// Mesmo visual do toast de comentários (.cm-toast): o CSS é compartilhado
// (portal.css define .cm-toast e .hn-toast juntos) e este módulo é o único
// dono do elemento — nada de duplicar a lógica em cada tela.
// Módulo ES puro (sem DOM global na importação): o documento só é tocado
// dentro de showToast, e pode ser injetado (testes).
export const TOAST_MS = 3000;      // tempo de cada aviso na tela
export const TOAST_GAP_MS = 300;   // espera a animação de saída (CSS .25s)

export function showToast(message, doc = globalThis.document) {
  if (!message || !doc || typeof doc.querySelector !== 'function' || typeof doc.createElement !== 'function') return false;
  let el = doc.querySelector('.hn-toast');
  if (!el) {
    el = doc.createElement('div');
    el.className = 'hn-toast';
    el.setAttribute('role', 'status');
    doc.body.appendChild(el);
  }
  el._queue ||= [];
  if (el._busy) {
    // Mensagem idêntica à última pedida não repete.
    if ((el._queue.at(-1) ?? el.textContent) !== message) el._queue.push(message);
    return true;
  }
  display(el, message);
  return true;
}

function display(el, message) {
  el._busy = true;
  el.textContent = message;
  el.classList.add('hn-toast--show');
  el._t = setTimeout(() => {
    el.classList.remove('hn-toast--show');
    el._t = setTimeout(() => {
      const next = el._queue.shift();
      if (next) display(el, next);
      else el._busy = false;
    }, TOAST_GAP_MS);
  }, TOAST_MS);
}