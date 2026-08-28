import { resolve } from 'node:path';

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, externalizeDepsPlugin } from 'electron-vite';

const nodeAliases = {
  '@main': resolve('src/main'),
  '@shared': resolve('src/shared'),
};

export default defineConfig({
  main: {
    resolve: { alias: nodeAliases },
    plugins: [externalizeDepsPlugin()],
  },
  preload: {
    resolve: { alias: nodeAliases },
    plugins: [externalizeDepsPlugin()],
  },
  renderer: {
    resolve: {
      alias: {
        '@renderer': resolve('src/renderer'),
        '@shared': resolve('src/shared'),
      },
    },
    plugins: [react(), tailwindcss()],
  },
});
