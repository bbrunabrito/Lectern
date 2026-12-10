// Build só da página de teste da interface (dados de exemplo): npm run dev:ui
import base from './vite.config.js';
import { mergeConfig } from 'vite';

export default mergeConfig(base, {
  build: { outDir: 'dist-dev', emptyOutDir: true, minify: false, rollupOptions: { input: 'dev/index.html' } },
});
