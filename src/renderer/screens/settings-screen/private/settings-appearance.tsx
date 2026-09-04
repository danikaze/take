import type { FC } from 'react';

import {
  SettingsGroup,
  SettingsRow,
} from '@renderer/components/shared/settings-group';
import { RadioButton, RadioGroup } from '@renderer/components/ui/radio-button';
import { Select } from '@renderer/components/ui/select';
import type { SelectOption } from '@renderer/components/ui/select';
import { TooltipIcon } from '@renderer/components/ui/tooltip-icon';
import { useSetting } from '@renderer/state/settings';
import type { DefaultLayout } from '@renderer/state/settings';
import { LAYOUT_PRESETS } from '@shared/api';
import { LAYOUT_PRESET_LABELS } from '@shared/constants';

import { rowMatches } from './settings-section';
import type { SettingsSectionProps } from './settings-section';

/** Displayed text of the theme row. */
const THEME_ROW = 'Theme Light Dark System';

/**
 * The default-layout select's entries: "restore the last one" first, then
 * the presets in toolbar order under their toolbar labels.
 */
const DEFAULT_LAYOUT_OPTIONS: SelectOption<DefaultLayout>[] = [
  { value: 'last', label: 'Restore the last layout' },
  ...LAYOUT_PRESETS.map((preset) => ({
    value: preset,
    label: LAYOUT_PRESET_LABELS[preset],
  })),
];

/** Displayed text of the default-layout row (label + its options). */
const DEFAULT_LAYOUT_ROW = [
  'Default layout',
  ...DEFAULT_LAYOUT_OPTIONS.map(({ label }) => label),
].join(' ');

/**
 * The Appearance settings group: the color theme — fixed light/dark, or
 * `system` following the OS (see `useThemeClass` in `state/settings.ts`) —
 * and the Workspace's default layout: which panel preset a file opens in,
 * or the last one that was showing, remembered across restarts (see
 * `setLayoutPreset` in `state/workspace.ts`).
 *
 * @param props - {@link SettingsSectionProps}.
 * @returns The rendered group.
 */
export const SettingsAppearance: FC<SettingsSectionProps> = ({ query }) => {
  const [theme, setTheme] = useSetting('theme');
  const [defaultLayout, setDefaultLayout] = useSetting('defaultLayout');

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
      {rowMatches(query, APPEARANCE_SECTION, DEFAULT_LAYOUT_ROW) && (
        <SettingsRow
          label={
            <>
              Default layout{' '}
              <TooltipIcon align="start">
                The panel arrangement the Workspace opens a file with — the
                toolbar's Layout buttons switch it from there
              </TooltipIcon>
            </>
          }
        >
          <Select
            size="sm"
            options={DEFAULT_LAYOUT_OPTIONS}
            value={defaultLayout}
            onChange={setDefaultLayout}
          />
        </SettingsRow>
      )}
    </SettingsGroup>
  );
};

/** The Appearance section's registration (see `settings-section.ts`). */
export const APPEARANCE_SECTION = {
  id: 'appearance',
  label: 'Appearance',
  rows: [THEME_ROW, DEFAULT_LAYOUT_ROW],
  alsoMatches: [
    'color',
    'dark mode',
    'night mode',
    'workspace',
    'panels',
    'startup',
  ],
  View: SettingsAppearance,
} as const;
