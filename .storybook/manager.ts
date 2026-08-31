import { MoonIcon, SunIcon } from '@storybook/icons';
import { createElement, useCallback } from 'react';
import { IconButton } from 'storybook/internal/components';
import { addons, types, useGlobals } from 'storybook/manager-api';

addons.register('theme-toggle', () => {
  addons.add('theme-toggle', {
    type: types.TOOL,
    title: 'Toggle theme',
    match: ({ viewMode }) => !!viewMode?.match(/^(story|docs)$/),
    render: () => {
      const [globals, updateGlobals] = useGlobals();
      const isDark = globals.theme === 'dark';

      const toggleTheme = useCallback(() => {
        updateGlobals({ theme: isDark ? 'light' : 'dark' });
      }, [isDark, updateGlobals]);

      return createElement(
        IconButton,
        {
          key: 'theme-toggle',
          title: isDark ? 'Switch to light theme' : 'Switch to dark theme',
          onClick: toggleTheme,
        },
        isDark ? createElement(SunIcon) : createElement(MoonIcon)
      );
    },
  });
});
