// @ts-check
import { defineConfig } from 'astro/config';

import mdx from '@astrojs/mdx';

export default defineConfig({
  site: 'https://danikaze.github.io',
  base: '/take/',
  trailingSlash: 'always',
  build: { assets: 'assets', inlineStylesheets: 'never' },
  // The prototype reuses the two captures from the repository README.
  vite: { server: { fs: { allow: ['.', '../docs/assets'] } } },
  outDir: './.build',
  integrations: [mdx()],
});
