// Paginação "Carregar mais" do portal (home e categorias).
// ES module, sem dependências de DOM no topo: as funções puras são testáveis
// em Node; só `loadMore` toca o DOM (botão e lista passados pelo chamador).
import { CONFIG } from './config.js';

/** Divide a resposta do feed em página + "há mais": o chamador pede um item
 *  a mais que a página; se o item extra vier, há mais páginas. Sem o item
 *  extra, esta era a última — e o botão some já neste clique, sem o clique
 *  extra vazio do bug B1 (total múltiplo exato do tamanho da página). */
export function nextPage(items, pageSize = CONFIG.pageSize) {
  const list = Array.isArray(items) ? items : [];
  return { page: list.slice(0, pageSize), hasMore: list.length > pageSize };
}

export function loadMore(btn, listEl, fetcher, render) {
  let busy = false;
  btn.addEventListener('click', async () => {
    if (busy) return; busy = true; btn.disabled = true; btn.textContent = 'Carregando…';
    try {
      const fetched = await fetcher(CONFIG.pageSize + 1);
      const { page, hasMore } = nextPage(fetched);
      listEl.insertAdjacentHTML('beforeend', page.map(render).join(''));
      if (!hasMore) btn.remove();
      else { btn.disabled = false; btn.textContent = 'Carregar mais'; }
    } catch { btn.disabled = false; btn.textContent = 'Tentar novamente'; }
    busy = false;
  });
}
