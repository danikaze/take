import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { StorybookConfig } from '@storybook/react-vite';
import tailwindcss from '@tailwindcss/vite';
import { mergeConfig } from 'vite';

const here = dirname(fileURLToPath(import.meta.url));

const config: StorybookConfig = {
  framework: { name: '@storybook/react-vite', options: {} },
  stories: ['../src/renderer/components/**/*.stories.@(ts|tsx)'],
  // Serves tests/assets/* at the dev-server root (e.g. /sample-h264.mp4) —
  // the real-file fixtures PanelVideo's `WithVideoElement` story plays,
  // shared with the e2e suite (see AGENTS.md roadmap 3.10).
  staticDirs: ['../tests/assets'],
  core: { disableTelemetry: true },
  viteFinal: (viteConfig) =>
    mergeConfig(viteConfig, {
      plugins: [tailwindcss()],
      resolve: {
        alias: {
          '@renderer': resolve(here, '../src/renderer'),
          '@shared': resolve(here, '../src/shared'),
        },
      },
    }),
};

export default config;
