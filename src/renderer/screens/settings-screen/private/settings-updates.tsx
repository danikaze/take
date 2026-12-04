import type { FC } from 'react';

import {
  SettingsGroup,
  SettingsRow,
} from '@renderer/components/shared/settings-group';
import { Select } from '@renderer/components/ui/select';
import { useSetting } from '@renderer/state/settings';
import type { FfmpegUpdateSchedule } from '@shared/api';

import { rowMatches } from './settings-section';
import type { SettingsSectionProps } from './settings-section';

const OPTIONS = [
  { value: 'never', label: 'Never' },
  { value: 'startup', label: 'On startup' },
  { value: 'weekly', label: 'Every 7 days' },
  { value: 'monthly', label: 'Monthly' },
] as const;
const ROWS = [
  { key: 'takeUpdateSchedule', label: 'Take updates' },
  { key: 'ffmpegUpdateSchedule', label: 'FFmpeg updates' },
] as const;

function searchableRow(label: string): string {
  return `${label} ${OPTIONS.map((option) => option.label).join(' ')}`;
}

const SettingsUpdates: FC<SettingsSectionProps> = ({ query }) => {
  const [takeSchedule, setTakeSchedule] = useSetting('takeUpdateSchedule');
  const [ffmpegSchedule, setFfmpegSchedule] = useSetting(
    'ffmpegUpdateSchedule'
  );
  const schedules = {
    takeUpdateSchedule: { value: takeSchedule, onChange: setTakeSchedule },
    ffmpegUpdateSchedule: {
      value: ffmpegSchedule,
      onChange: setFfmpegSchedule,
    },
  };
  return (
    <SettingsGroup title="Updates">
      {ROWS.filter(({ label }) =>
        rowMatches(query, UPDATES_SECTION, searchableRow(label))
      ).map(({ key, label }) => (
        <SettingsRow key={key} label={label}>
          <Select<FfmpegUpdateSchedule>
            aria-label={label}
            size="sm"
            options={OPTIONS}
            {...schedules[key]}
          />
        </SettingsRow>
      ))}
    </SettingsGroup>
  );
};

export const UPDATES_SECTION = {
  id: 'updates',
  label: 'Updates',
  rows: ROWS.map(({ label }) => searchableRow(label)),
  View: SettingsUpdates,
} as const;
