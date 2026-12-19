import '../../design/tokens.css';
import '../../design/base.css';
import './ui/styles.css';
import { createMobileApi } from './api.js';
import { attachMediaBridge } from './adapters/media.js';
import { attachCellularGuard } from './adapters/network.js';

async function boot() {
  const { tg, store } = createMobileApi();
  attachCellularGuard(store);
  await store.ready;

  if ('serviceWorker' in navigator) {
    try {
      await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
      attachMediaBridge(tg);
    } catch (err) {
      console.warn('SW registration failed:', err);
    }
  }

  await import('./ui/app.js');
}

boot();

// Abertura: fica pelo menos 2,6 s (a animação inteira) e some assim que o app pronto desenha a primeira tela.
(() => {
  const el = document.getElementById('splash');
  if (!el) return;
  const t0 = performance.now();
  let done = false;
  const hide = () => {
    if (done) return;
    done = true;
    const wait = Math.max(0, 2600 - (performance.now() - t0));
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 600); }, wait);
  };
  window.addEventListener('lectern:ready', hide, { once: true });
  setTimeout(hide, 45000); // rede muito lenta: não deixa a abertura presa para sempre
})();
