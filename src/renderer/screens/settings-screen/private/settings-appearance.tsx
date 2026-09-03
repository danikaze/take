import type { FC } from 'react';

import {
  SettingsGroup,
  SettingsRow,
} from '@renderer/components/shared/settings-group';
import { RadioButton, RadioGroup } from '@renderer/components/ui/radio-button';
import { useSetting } from '@renderer/state/settings';

/**
 * The Appearance settings group: the color theme — fixed light/dark, or
 * `system` following the OS (see `useThemeClass` in `state/settings.ts`).
 *
 * @returns The rendered group.
 */
export const SettingsAppearance: FC = () => {
  const [theme, setTheme] = useSetting('theme');

  return (
    <SettingsGroup title="Appearance">
      <SettingsRow label="Theme">
        <RadioGroup value={theme} onChange={setTheme}>
          <RadioButton value="light" label="Light" />
          <RadioButton value="dark" label="Dark" />
          <RadioButton value="system" label="System" />
        </RadioGroup>
      </SettingsRow>
    </SettingsGroup>
  );
};
