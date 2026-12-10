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
