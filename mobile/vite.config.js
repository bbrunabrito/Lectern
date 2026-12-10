import { defineConfig } from 'vite';
import { nodePolyfills } from 'vite-plugin-node-polyfills';
import path from 'path';
import { readFileSync } from 'fs';

const ver = JSON.parse(readFileSync(path.resolve(__dirname, 'version.json'), 'utf8'));

export default defineConfig({
  define: { __APP_VERSION_CODE__: ver.versionCode, __APP_VERSION_NAME__: JSON.stringify(ver.versionName) },
  resolve: {
    alias: {
      telegram: path.resolve(__dirname, 'node_modules/telegram'),
      'big-integer': path.resolve(__dirname, 'node_modules/big-integer'),
      'vite-plugin-node-polyfills/shims/buffer': path.resolve(__dirname, 'node_modules/vite-plugin-node-polyfills/shims/buffer'),
      'vite-plugin-node-polyfills/shims/global': path.resolve(__dirname, 'node_modules/vite-plugin-node-polyfills/shims/global'),
      'vite-plugin-node-polyfills/shims/process': path.resolve(__dirname, 'node_modules/vite-plugin-node-polyfills/shims/process'),
    },
  },
  plugins: [
    nodePolyfills({
      include: ['buffer', 'process', 'events', 'crypto', 'stream', 'util', 'path', 'os', 'fs'],
      globals: {
        Buffer: true,
        global: true,
        process: true,
      },
    }),
  ],
  build: {
    outDir: 'dist',
    target: 'es2020',
  },
});
