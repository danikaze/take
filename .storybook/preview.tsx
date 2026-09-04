import type { Decorator, Preview } from '@storybook/react-vite';

import '@renderer/assets/main.css';
import {
  AppConstantsProvider,
  DEFAULT_APP_CONSTANTS,
} from '@renderer/shared/app-constants';

/**
 * Applies the selected theme (toolbar) the same way the app does: a `dark`
 * class on the document root switching the design-token values in main.css.
 *
 * @param Story - The story being rendered.
 * @param context - Storybook render context (reads `globals.theme`).
 * @returns The story wrapped in a themed, padded container.
 */
const withTheme: Decorator = (Story, context) => {
  document.documentElement.classList.toggle(
    'dark',
    context.globals.theme === 'dark'
  );
  return (
    <div className="min-h-screen bg-app p-6 text-ink">
      <Story />
    </div>
  );
};

/**
 * Provides the app constants the way the app shell does — except Storybook
 * has no preload, so the deterministic placeholder constants are injected
 * with the toolbar-selected platform, letting stories preview
 * platform-dependent UI copy (the ⌘/Ctrl key label) on demand.
 *
 * @param Story - The story being rendered.
 * @param context - Storybook render context (reads `globals.platform`).
 * @returns The story wrapped in the provider.
 */
const withAppConstants: Decorator = (Story, context) => (
  <AppConstantsProvider
    value={{
      ...DEFAULT_APP_CONSTANTS,
      platform: context.globals.platform as string,
    }}
  >
    <Story />
  </AppConstantsProvider>
);

const preview: Preview = {
  decorators: [withTheme, withAppConstants],
  globalTypes: {
    platform: {
      description: 'Platform behind useAppConstants (⌘ vs Ctrl labels)',
      toolbar: {
        title: 'Platform',
        icon: 'browser',
        items: [
          { value: 'darwin', title: 'macOS' },
          { value: 'win32', title: 'Windows / Linux' },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { theme: 'light', platform: 'darwin' },
  parameters: { layout: 'fullscreen' },
};

export default preview;
