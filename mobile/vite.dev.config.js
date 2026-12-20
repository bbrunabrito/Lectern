// Build só da página de teste da interface (dados de exemplo): npm run dev:ui
import base from './vite.config.js';
import { mergeConfig } from 'vite';

// vite.config.js pode exportar um objeto ou uma função ({ mode }) => objeto.
export default (env) => mergeConfig(typeof base === 'function' ? base(env) : base, {
  build: { outDir: 'dist-dev', emptyOutDir: true, minify: false, rollupOptions: { input: 'dev/index.html' } },
});
