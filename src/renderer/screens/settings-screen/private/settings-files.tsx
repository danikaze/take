import type { FC } from 'react';

import {
  SettingsGroup,
  SettingsRow,
} from '@renderer/components/shared/settings-group';
import { NumberInput } from '@renderer/components/ui/number-input';
import { Select } from '@renderer/components/ui/select';
import type { SelectOption } from '@renderer/components/ui/select';
import { TooltipIcon } from '@renderer/components/ui/tooltip-icon';
import { useSetting } from '@renderer/state/settings';
import type { StartupMode } from '@shared/api';

import { rowMatches } from './settings-section';
import type { SettingsSectionProps } from './settings-section';

const RECENT_FILES_LABEL = 'Recent files';
const STARTUP_LABEL = 'On startup';
const STARTUP_OPTIONS: SelectOption<StartupMode>[] = [
  { value: 'welcome', label: 'Welcome screen' },
  { value: 'resume', label: 'Resume open file' },
];

/**
 * Edits startup behavior and how many recently opened files Take remembers.
 *
 * @param props - The current Settings search query.
 * @returns The rendered Files & output settings group.
 */
const SettingsFiles: FC<SettingsSectionProps> = ({ query }) => {
  const [limit, setLimit] = useSetting('recentFileLimit');
  const [startupMode, setStartupMode] = useSetting('startupMode');

  return (
    <SettingsGroup title="Files & output">
      {rowMatches(query, FILES_SECTION, STARTUP_LABEL) && (
        <SettingsRow label={STARTUP_LABEL}>
          <Select
            aria-label={STARTUP_LABEL}
            size="sm"
            options={STARTUP_OPTIONS}
            value={startupMode}
            onChange={setStartupMode}
          />
        </SettingsRow>
      )}
      {rowMatches(query, FILES_SECTION, RECENT_FILES_LABEL) && (
        <SettingsRow
          label={
            <>
              {RECENT_FILES_LABEL}{' '}
              <TooltipIcon align="start">
                Number of recent files to remember
              </TooltipIcon>
            </>
          }
        >
          <label>
            <span className="sr-only">{RECENT_FILES_LABEL}</span>
            <NumberInput
              size="sm"
              className="w-16"
              value={limit}
              onChange={setLimit}
              commitOnBlur
              min={0}
              max={Number.MAX_SAFE_INTEGER}
              step={1}
            />
          </label>
        </SettingsRow>
      )}
    </SettingsGroup>
  );
};

/** The Files & output section's registration. */
export const FILES_SECTION = {
  id: 'files',
  label: 'Files & output',
  rows: [STARTUP_LABEL, RECENT_FILES_LABEL],
  alsoMatches: ['history', 'welcome', 'resume'],
  View: SettingsFiles,
} as const;
