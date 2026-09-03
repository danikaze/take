import type { FC } from 'react';

import {
  SettingsGroup,
  SettingsRow,
} from '@renderer/components/shared/settings-group';
import { RadioButton, RadioGroup } from '@renderer/components/ui/radio-button';
import { useSetting } from '@renderer/state/settings';

import { rowMatches } from './settings-section';
import type { SettingsSectionProps } from './settings-section';

/** Displayed text of the theme row. */
const THEME_ROW = 'Theme Light Dark System';

/**
 * The Appearance settings group: the color theme — fixed light/dark, or
 * `system` following the OS (see `useThemeClass` in `state/settings.ts`).
 *
 * @param props - {@link SettingsSectionProps}.
 * @returns The rendered group.
 */
export const SettingsAppearance: FC<SettingsSectionProps> = ({ query }) => {
  const [theme, setTheme] = useSetting('theme');

  return (
    <SettingsGroup title="Appearance">
      {rowMatches(query, APPEARANCE_SECTION, THEME_ROW) && (
        <SettingsRow label="Theme">
          <RadioGroup value={theme} onChange={setTheme}>
            <RadioButton value="light" label="Light" />
            <RadioButton value="dark" label="Dark" />
            <RadioButton value="system" label="System" />
          </RadioGroup>
        </SettingsRow>
      )}
    </SettingsGroup>
  );
};

/** The Appearance section's registration (see `settings-section.ts`). */
export const APPEARANCE_SECTION = {
  id: 'appearance',
  label: 'Appearance',
  rows: [THEME_ROW],
  alsoMatches: ['color', 'dark mode', 'night mode'],
  View: SettingsAppearance,
} as const;
