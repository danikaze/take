import type { FC } from 'react';

import {
  SettingsGroup,
  SettingsRow,
} from '@renderer/components/shared/settings-group';
import { Select } from '@renderer/components/ui/select';
import type { SelectOption } from '@renderer/components/ui/select';
import { TooltipIcon } from '@renderer/components/ui/tooltip-icon';
import { useSetting } from '@renderer/state/settings';
import type { LogThreshold } from '@shared/logs';

import { rowMatches } from './settings-section';
import type { SettingsSectionProps } from './settings-section';

const FILE_LOG_LEVEL_OPTIONS: SelectOption<LogThreshold>[] = [
  { value: 'off', label: 'Off' },
  { value: 'error', label: 'Errors' },
  { value: 'warn', label: 'Warnings and errors' },
  { value: 'info', label: 'Info and above' },
  { value: 'debug', label: 'Everything (debug)' },
];

/** Displayed text of the log-file level row (label + its options). */
const FILE_LOG_LEVEL_ROW = [
  'Log file',
  ...FILE_LOG_LEVEL_OPTIONS.map(({ label }) => label),
].join(' ');

const SettingsAdvanced: FC<SettingsSectionProps> = ({ query }) => {
  const [fileLogLevel, setFileLogLevel] = useSetting('fileLogLevel');

  return (
    <SettingsGroup title="Advanced">
      {rowMatches(query, ADVANCED_SECTION, FILE_LOG_LEVEL_ROW) && (
        <SettingsRow
          label={
            <>
              Log file{' '}
              <TooltipIcon align="start">
                What the app writes to its log file — the Logs screen always
                shows every entry, whatever this says
              </TooltipIcon>
            </>
          }
        >
          <Select
            size="sm"
            options={FILE_LOG_LEVEL_OPTIONS}
            value={fileLogLevel}
            onChange={setFileLogLevel}
          />
        </SettingsRow>
      )}
    </SettingsGroup>
  );
};

export const ADVANCED_SECTION = {
  id: 'advanced',
  label: 'Advanced',
  rows: [FILE_LOG_LEVEL_ROW],
  alsoMatches: ['logs', 'logging', 'verbosity', 'debug'],
  View: SettingsAdvanced,
} as const;
