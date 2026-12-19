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
import type {
  AfterSaveMode,
  EditedOutputFormat,
  StartupMode,
} from '@shared/api';

import { rowMatches } from './settings-section';
import type { SettingsSectionProps } from './settings-section';

const RECENT_FILES_LABEL = 'Recent files';
const STARTUP_LABEL = 'On startup';
const AFTER_SAVE_LABEL = 'After save';
const AFTER_SAVE_OPTIONS: SelectOption<AfterSaveMode>[] = [
  { value: 'revert', label: 'Revert to original file' },
  { value: 'keep', label: 'Keep original file with changes' },
  { value: 'open', label: 'Open saved file' },
];
const OUTPUT_FORMAT_LABEL = 'Output format';
const OUTPUT_FORMAT_OPTIONS: SelectOption<EditedOutputFormat>[] = [
  { value: 'source', label: 'Same as input media' },
  { value: 'mkv', label: '.mkv' },
  { value: 'mp4', label: '.mp4' },
];
const STARTUP_OPTIONS: SelectOption<StartupMode>[] = [
  { value: 'welcome', label: 'Welcome screen' },
  { value: 'resume', label: 'Resume open file' },
];

/**
 * Edits startup, file history, and the format of edited copies.
 *
 * @param props - The current Settings search query.
 * @returns The rendered Files & output settings group.
 */
const SettingsFiles: FC<SettingsSectionProps> = ({ query }) => {
  const [limit, setLimit] = useSetting('recentFileLimit');
  const [startupMode, setStartupMode] = useSetting('startupMode');
  const [afterSave, setAfterSave] = useSetting('afterSave');
  const [outputFormat, setOutputFormat] = useSetting('editedOutputFormat');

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
      {rowMatches(query, FILES_SECTION, AFTER_SAVE_LABEL) && (
        <SettingsRow label={AFTER_SAVE_LABEL}>
          <Select
            aria-label={AFTER_SAVE_LABEL}
            size="sm"
            options={AFTER_SAVE_OPTIONS}
            value={afterSave}
            onChange={setAfterSave}
          />
        </SettingsRow>
      )}
      {rowMatches(query, FILES_SECTION, OUTPUT_FORMAT_LABEL) && (
        <SettingsRow
          label={
            <>
              {OUTPUT_FORMAT_LABEL}{' '}
              <TooltipIcon align="start">
                Container for edited media copies. Existing audio and video
                codecs must be compatible with the selected container.
              </TooltipIcon>
            </>
          }
        >
          <Select
            aria-label={OUTPUT_FORMAT_LABEL}
            size="sm"
            options={OUTPUT_FORMAT_OPTIONS}
            value={outputFormat}
            onChange={setOutputFormat}
          />
        </SettingsRow>
      )}
      {rowMatches(query, FILES_SECTION, RECENT_FILES_LABEL) && (
        <SettingsRow
          hint="files"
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
  rows: [
    STARTUP_LABEL,
    AFTER_SAVE_LABEL,
    RECENT_FILES_LABEL,
    OUTPUT_FORMAT_LABEL,
  ],
  alsoMatches: ['history', 'welcome', 'resume'],
  View: SettingsFiles,
} as const;
