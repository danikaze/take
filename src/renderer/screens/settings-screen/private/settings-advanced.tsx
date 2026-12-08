import type { FC } from 'react';

import {
  SettingsGroup,
  SettingsRow,
} from '@renderer/components/shared/settings-group';
import { Button } from '@renderer/components/ui/button';
import { Path } from '@renderer/components/ui/path';
import { Select } from '@renderer/components/ui/select';
import type { SelectOption } from '@renderer/components/ui/select';
import { TooltipIcon } from '@renderer/components/ui/tooltip-icon';
import {
  chooseCacheFolder,
  openCacheFolder,
  resolveCacheFolder,
  useSetting,
} from '@renderer/state/settings';
import { USER_DATA_FOLDER_LABEL } from '@shared/api';
import type { LogThreshold } from '@shared/logs';

import { SettingNumberInput } from './setting-number-input';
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

const CACHE_FOLDER_ROW = 'Cache folder';
const CACHE_LIMIT_ROWS = [
  ['Cache max size (MB)', 'cacheMaxSizeMb', undefined],
  ['Cache max age (days)', 'cacheMaxAgeDays', undefined],
  ['Cache max files', 'cacheMaxFiles', 1],
  ['Downloaded subtitle cache max files', 'subtitleCacheMaxFiles', 1],
] as const;

const SettingsAdvanced: FC<SettingsSectionProps> = ({ query }) => {
  const [fileLogLevel, setFileLogLevel] = useSetting('fileLogLevel');
  const [cacheFolder, setCacheFolder] = useSetting('cacheFolder');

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
      {rowMatches(query, ADVANCED_SECTION, CACHE_FOLDER_ROW) && (
        <SettingsRow label={CACHE_FOLDER_ROW}>
          <Path
            path={cacheFolder || `${USER_DATA_FOLDER_LABEL}/.cache`}
            resolvePath={resolveCacheFolder}
            onOpenFolder={openCacheFolder}
          />
          <Button
            size="sm"
            onClick={() => void chooseCacheFolder(setCacheFolder)}
          >
            Choose folder…
          </Button>
          {cacheFolder && (
            <Button size="sm" onClick={() => setCacheFolder('')}>
              Use default
            </Button>
          )}
        </SettingsRow>
      )}
      {CACHE_LIMIT_ROWS.map(
        ([label, setting, step]) =>
          rowMatches(query, ADVANCED_SECTION, label) && (
            <SettingsRow
              key={setting}
              label={
                setting === 'subtitleCacheMaxFiles' ? (
                  <>
                    {label}{' '}
                    <TooltipIcon align="start" label="About the subtitle cache">
                      Downloaded subtitles use this file limit. The cache age
                      and size limits apply only to the media cache.
                    </TooltipIcon>
                  </>
                ) : (
                  label
                )
              }
            >
              <SettingNumberInput setting={setting} min={0} step={step} />
            </SettingsRow>
          )
      )}
    </SettingsGroup>
  );
};

export const ADVANCED_SECTION = {
  id: 'advanced',
  label: 'Advanced',
  rows: [
    FILE_LOG_LEVEL_ROW,
    CACHE_FOLDER_ROW,
    ...CACHE_LIMIT_ROWS.map(([label]) => label),
  ],
  alsoMatches: ['logs', 'logging', 'verbosity', 'debug'],
  View: SettingsAdvanced,
} as const;
