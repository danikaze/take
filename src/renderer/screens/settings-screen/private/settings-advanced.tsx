import { useEffect, useState, type FC } from 'react';

import {
  SettingsGroup,
  SettingsRow,
} from '@renderer/components/shared/settings-group';
import { Button } from '@renderer/components/ui/button';
import { RemoveIcon } from '@renderer/components/ui/icons';
import { Path } from '@renderer/components/ui/path';
import { Select } from '@renderer/components/ui/select';
import type { SelectOption } from '@renderer/components/ui/select';
import { Tooltip } from '@renderer/components/ui/tooltip';
import { TooltipIcon } from '@renderer/components/ui/tooltip-icon';
import { log } from '@renderer/state/logs';
import {
  chooseCacheFolder,
  clearMediaCache,
  openCacheFolder,
  readMediaCacheUsage,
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
const CLEAR_CACHE_LABEL = 'Clear cache folder';
const megabytes = new Intl.NumberFormat(undefined, {
  maximumFractionDigits: 1,
});
const CACHE_LIMIT_ROWS = (
  [
    [
      'Cache max size',
      'cacheMaxSizeMb',
      undefined,
      'Maximum disk space for cached media data. Set to 0 to disable media caching.',
      'MB',
    ],
    [
      'Cache max age',
      'cacheMaxAgeDays',
      undefined,
      'Number of days media data can go unused before it is removed. Set to 0 to disable media caching.',
      'days',
    ],
    [
      'Cache max files',
      'cacheMaxFiles',
      1,
      'Maximum number of source media files that can have cached data. Set to 0 to disable media caching.',
      'files',
    ],
    [
      'Downloaded subtitle cache max files',
      'subtitleCacheMaxFiles',
      1,
      'Maximum downloaded subtitles kept per provider folder. Set to 0 to disable subtitle caching. The age and size limits apply only to the media cache.',
      'files',
    ],
  ] as const
).map(([label, setting, step, description, unit]) => ({
  label,
  setting,
  step,
  description,
  unit,
  searchText: label.endsWith(` ${unit}`) ? label : `${label} ${unit}`,
}));

function MediaCacheUsage() {
  const [bytes, setBytes] = useState<number | null>();
  const [clearing, setClearing] = useState(false);
  const [clearError, setClearError] = useState(false);

  useEffect(() => {
    if (clearing) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function refresh() {
      try {
        const used = await readMediaCacheUsage();
        if (active) setBytes(used);
      } catch {
        if (active) setBytes(null);
      } finally {
        if (active) timer = setTimeout(() => void refresh(), 5000);
      }
    }
    void refresh();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [clearing]);

  async function clear() {
    setClearing(true);
    setClearError(false);
    try {
      const remaining = await clearMediaCache();
      setBytes(remaining);
      setClearError(remaining > 0);
    } catch (error) {
      setClearError(true);
      log.warn('Could not clear the media cache:', error);
    } finally {
      setClearing(false);
    }
  }

  let usage = 'Checking cache usage…';
  if (bytes === null) usage = 'Cache usage unavailable';
  else if (bytes !== undefined) {
    const size =
      bytes > 0 && bytes < 100_000
        ? '<0.1'
        : megabytes.format(bytes / 1_000_000);
    usage = `(${size} MB currently used)`;
  }

  const disabled = clearing || bytes === 0;
  return (
    <>
      <span className="text-[11px] text-ink-soft">MB</span>
      <span className="text-[11px] text-ink-soft">{usage}</span>
      <Tooltip content={CLEAR_CACHE_LABEL} focusable={disabled}>
        <Button
          ariaLabel={CLEAR_CACHE_LABEL}
          className="group"
          size="sm"
          square
          disabled={disabled}
          onClick={() => void clear()}
        >
          <RemoveIcon
            size={13}
            className="text-ink-soft group-data-hover:text-danger"
          />
        </Button>
      </Tooltip>
      {clearError && (
        <span role="alert" className="text-[11px] text-danger">
          Could not clear all cached media
        </span>
      )}
    </>
  );
}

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
        <SettingsRow
          label={
            <>
              {CACHE_FOLDER_ROW}{' '}
              <TooltipIcon align="start" label="About the cache folder">
                Where TAKE stores cached media data and downloaded subtitles.
              </TooltipIcon>
            </>
          }
        >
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
        ({ label, setting, step, description, unit, searchText }) =>
          rowMatches(query, ADVANCED_SECTION, searchText) && (
            <SettingsRow
              key={setting}
              hint={setting === 'cacheMaxSizeMb' ? undefined : unit}
              label={
                <>
                  {label}{' '}
                  <TooltipIcon
                    align="start"
                    label={`About ${label.toLowerCase()}`}
                  >
                    {description}
                  </TooltipIcon>
                </>
              }
            >
              <SettingNumberInput setting={setting} min={0} step={step} />
              {setting === 'cacheMaxSizeMb' && (
                <MediaCacheUsage key={cacheFolder} />
              )}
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
    ...CACHE_LIMIT_ROWS.map(({ searchText }) => searchText),
  ],
  alsoMatches: ['logs', 'logging', 'verbosity', 'debug'],
  View: SettingsAdvanced,
} as const;
