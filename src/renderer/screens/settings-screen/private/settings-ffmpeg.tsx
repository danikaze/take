import { useState } from 'react';
import type { FC } from 'react';

import {
  SettingsGroup,
  SettingsRow,
} from '@renderer/components/shared/settings-group';
import { Button } from '@renderer/components/ui/button';
import { Path } from '@renderer/components/ui/path';
import { Select } from '@renderer/components/ui/select';
import { Spinner } from '@renderer/components/ui/spinner';
import { Tag } from '@renderer/components/ui/tag';
import {
  detectSystemBinaries,
  selectDetectedSystem,
  selectFfmpegSource,
  useFfmpegResolution,
  useFfmpegUpdate,
} from '@renderer/state/ffmpeg';
import { openFfmpegManager } from '@renderer/state/ffmpeg-install';
import { log } from '@renderer/state/logs';
import { openPathFolder } from '@renderer/state/path';
import { useSetting } from '@renderer/state/settings';
import { BINARY_NAMES, isFfmpegReady } from '@shared/api';
import type {
  BinaryErrorKind,
  FfmpegSource,
  FfmpegStatus,
  FfmpegUpdateSchedule,
} from '@shared/api';

import { rowMatches } from './settings-section';
import type { SettingsSectionProps } from './settings-section';

const SYSTEM_ROW = 'System install Detect again Use detected system tools';
const MANAGED_ROW =
  'Take install Install Check for updates Update available Download';
const UPDATE_SCHEDULE_LABEL = 'Automatically check for FFmpeg updates';
const UPDATE_SCHEDULE_OPTIONS = [
  { value: 'never', label: 'Never' },
  { value: 'startup', label: 'On startup' },
  { value: 'weekly', label: 'Every 7 days' },
  { value: 'monthly', label: 'Monthly' },
] as const;
const UPDATE_SCHEDULE_ROW = [
  UPDATE_SCHEDULE_LABEL,
  ...UPDATE_SCHEDULE_OPTIONS.map(({ label }) => label),
].join(' ');
const SOURCE_LABEL = 'FFmpeg source';
const SOURCE_OPTIONS = [
  { value: 'managed', label: 'Use Take-provided ffmpeg and ffprobe' },
  { value: 'system', label: 'Use system-provided ffmpeg and ffprobe' },
] as const;
const SOURCE_ROW = [
  SOURCE_LABEL,
  ...SOURCE_OPTIONS.map(({ label }) => label),
].join(' ');

const ERROR_LABELS: Record<BinaryErrorKind, string> = {
  'missing': 'file not found',
  'not-executable': 'not executable',
  'not-ffmpeg': 'not a recognized binary',
  'wrong-binary': 'points at the other binary',
  'timeout': 'did not answer in time',
};

const BinaryVersions: FC<{ status?: FfmpegStatus }> = ({ status }) => {
  if (!status) return <Spinner size={14} />;
  return (
    <div className="min-w-0 space-y-1 self-stretch">
      {BINARY_NAMES.map((name) => {
        const { version, path, error, source, managed } = status[name];
        return (
          <div
            key={name}
            className="flex min-w-0 flex-col items-start gap-1 text-xs"
          >
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <strong>{name}</strong>
              {version === undefined ? (
                <span className={error ? 'text-danger' : 'text-warn'}>
                  {error ? ERROR_LABELS[error.kind] : 'Not found'}
                </span>
              ) : (
                <span className="select-text">{version}</span>
              )}
              {source === 'configured' && !managed && (
                <Tag>configured path</Tag>
              )}
            </div>
            {path && (
              <Path path={path} onOpenFolder={() => openPathFolder(path)} />
            )}
          </div>
        );
      })}
    </div>
  );
};

const SettingsFfmpeg: FC<SettingsSectionProps> = ({ query }) => {
  const resolution = useFfmpegResolution();
  const availableUpdate = useFfmpegUpdate();
  const [updateSchedule, setUpdateSchedule] = useSetting(
    'ffmpegUpdateSchedule'
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const hasOverride =
    resolution &&
    BINARY_NAMES.some(
      (name) => resolution.system[name].source === 'configured'
    );

  const change = async (
    operation: () => Promise<unknown>,
    message: string
  ): Promise<void> => {
    setBusy(true);
    setError(undefined);
    try {
      if ((await operation()) === false) setError(message);
    } catch (error) {
      log.error(message, error);
      setError(message);
    } finally {
      setBusy(false);
    }
  };

  const selectSource = (source: FfmpegSource): void => {
    void change(
      () => selectFfmpegSource(source),
      'The selected FFmpeg pair is unavailable.'
    );
  };

  return (
    <SettingsGroup title="FFmpeg">
      {rowMatches(query, FFMPEG_SECTION, SYSTEM_ROW) && (
        <SettingsRow label="System install" align="start">
          <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
            <BinaryVersions status={resolution?.detected} />
            {hasOverride && (
              <div className="min-w-0 self-stretch">
                <p className="mb-1 text-xs text-ink-soft">
                  Manually selected tools
                </p>
                <BinaryVersions status={resolution.system} />
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                disabled={busy || !resolution}
                onClick={() =>
                  void change(detectSystemBinaries, 'System detection failed.')
                }
              >
                Detect again
              </Button>
              {hasOverride && (
                <Button
                  size="sm"
                  disabled={busy || !isFfmpegReady(resolution.detected)}
                  onClick={() =>
                    void change(
                      selectDetectedSystem,
                      'The detected system pair is unavailable.'
                    )
                  }
                >
                  Use detected system tools
                </Button>
              )}
            </div>
          </div>
        </SettingsRow>
      )}
      {rowMatches(query, FFMPEG_SECTION, MANAGED_ROW) && (
        <SettingsRow label="Take install" align="start">
          <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
            <BinaryVersions status={resolution?.managed} />
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                disabled={!resolution}
                onClick={openFfmpegManager}
              >
                {availableUpdate
                  ? 'Update available…'
                  : resolution && isFfmpegReady(resolution.managed)
                    ? 'Check for updates…'
                    : 'Install…'}
              </Button>
              {availableUpdate && (
                <span className="text-xs text-ok">
                  FFmpeg {availableUpdate} available
                </span>
              )}
            </div>
          </div>
        </SettingsRow>
      )}
      {rowMatches(query, FFMPEG_SECTION, SOURCE_ROW) && (
        <SettingsRow label={SOURCE_LABEL}>
          <div className="flex min-w-0 flex-col items-start gap-1">
            <Select
              aria-label={SOURCE_LABEL}
              size="sm"
              disabled={busy || !resolution}
              options={SOURCE_OPTIONS.map((option) => ({
                ...option,
                disabled:
                  !resolution || !isFfmpegReady(resolution[option.value]),
              }))}
              value={resolution?.source ?? null}
              onChange={selectSource}
            />
            {resolution && !isFfmpegReady(resolution.active) && (
              <p className="text-xs text-warn">
                The selected source is unavailable.
              </p>
            )}
          </div>
        </SettingsRow>
      )}
      {rowMatches(query, FFMPEG_SECTION, UPDATE_SCHEDULE_ROW) && (
        <SettingsRow label={UPDATE_SCHEDULE_LABEL}>
          <Select<FfmpegUpdateSchedule>
            aria-label={UPDATE_SCHEDULE_LABEL}
            size="sm"
            options={UPDATE_SCHEDULE_OPTIONS}
            value={updateSchedule}
            onChange={setUpdateSchedule}
          />
        </SettingsRow>
      )}
      {error && (
        <p role="alert" className="px-3 pb-2 text-xs text-danger">
          {error}
        </p>
      )}
    </SettingsGroup>
  );
};

export const FFMPEG_SECTION = {
  id: 'ffmpeg',
  label: 'FFmpeg',
  rows: [SYSTEM_ROW, MANAGED_ROW, SOURCE_ROW, UPDATE_SCHEDULE_ROW],
  alsoMatches: [
    'binary',
    'binaries',
    'ffprobe',
    'homebrew',
    'detection',
    'executable',
  ],
  View: SettingsFfmpeg,
} as const;
