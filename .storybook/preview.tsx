import type { Decorator, Preview } from '@storybook/react-vite';

import '@renderer/assets/main.css';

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

const preview: Preview = {
  decorators: [withTheme],
  globalTypes: {
    theme: {
      description: 'Color theme',
      toolbar: {
        title: 'Theme',
        icon: 'mirror',
        items: ['light', 'dark'],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { theme: 'light' },
  parameters: { layout: 'fullscreen' },
};

export default preview;
