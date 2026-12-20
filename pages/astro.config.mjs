// @ts-check
import { defineConfig } from 'astro/config';

import mdx from '@astrojs/mdx';

export default defineConfig({
  site: 'https://danikaze.github.io',
  base: '/take/',
  trailingSlash: 'always',
  build: { assets: 'assets', inlineStylesheets: 'never' },
  outDir: './.build',
  integrations: [mdx()],
});
