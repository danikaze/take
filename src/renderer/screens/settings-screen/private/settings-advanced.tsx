import { useState } from 'react';
import type { FC } from 'react';

import {
  SettingsGroup,
  SettingsRow,
} from '@renderer/components/shared/settings-group';
import { Button } from '@renderer/components/ui/button';
import { Code } from '@renderer/components/ui/code';
import { Spinner } from '@renderer/components/ui/spinner';
import { Tag } from '@renderer/components/ui/tag';
import { useFfmpegActions, useFfmpegStatus } from '@renderer/state/ffmpeg';
import type {
  BinaryErrorKind,
  BinaryName,
  BinarySource,
  BinaryStatus,
} from '@shared/api';

import { rowMatches } from './settings-section';
import type { SettingsSectionProps } from './settings-section';

/** Displayed text of the ffmpeg row (the label plus every status word it can show). */
const FFMPEG_ROW = 'ffmpeg version path system install configured not found';

/** Displayed text of the ffprobe row. */
const FFPROBE_ROW = 'ffprobe version path system install configured not found';

/** Displayed text of the detection row. */
const DETECT_ROW = 'System install Detect again looks for an installed copy';

/** The source tag's copy per {@link BinarySource}. */
const SOURCE_LABELS: Record<BinarySource, string> = {
  configured: 'configured path',
  detected: 'system install',
  none: 'not found',
};

/** The failure copy per {@link BinaryErrorKind}. */
const ERROR_LABELS: Record<BinaryErrorKind, string> = {
  'missing': 'file not found',
  'not-executable': 'not executable',
  'not-ffmpeg': 'not a recognized binary',
  'wrong-binary': 'points at the other binary',
  'timeout': 'did not answer in time',
};

/** Props for {@link BinaryStatusRow}. */
type BinaryStatusRowProps = {
  /** Which binary the row describes. */
  name: BinaryName;
  /** Its resolution, or `undefined` while the first snapshot is still on its way. */
  status: BinaryStatus | undefined;
};

/**
 * One binary's row: its version and where it came from, the path main
 * spawns, or why the configured path failed its probe.
 *
 * @param props - {@link BinaryStatusRowProps}.
 * @returns The rendered row.
 */
const BinaryStatusRow: FC<BinaryStatusRowProps> = ({ name, status }) => {
  return (
    <SettingsRow label={<Code>{name}</Code>}>
      {!status ? (
        <Spinner size={14} />
      ) : (
        <span className="flex min-w-0 flex-wrap items-center gap-2 text-xs">
          {status.version !== undefined ? (
            <>
              <span className="text-ink">{status.version}</span>
              <Tag>{SOURCE_LABELS[status.source]}</Tag>
            </>
          ) : status.error ? (
            <span className="text-danger">
              {ERROR_LABELS[status.error.kind]}
            </span>
          ) : (
            <span className="text-warn">{SOURCE_LABELS.none}</span>
          )}
          {status.path !== undefined && (
            <Code className="truncate">{status.path}</Code>
          )}
        </span>
      )}
    </SettingsRow>
  );
};

/**
 * The Advanced settings group: the resolved `ffmpeg`/`ffprobe` binaries
 * (roadmap step 4) — per binary, the version main probed, its source and
 * path, or the probe's failure — and "Detect again", which looks for a
 * system install once more and re-resolves. Choosing a path by hand, and
 * the managed download, join this section with roadmap 4.1 b/c.
 *
 * @param props - {@link SettingsSectionProps}.
 * @returns The rendered group.
 */
export const SettingsAdvanced: FC<SettingsSectionProps> = ({ query }) => {
  const status = useFfmpegStatus();
  const { detectSystemBinaries } = useFfmpegActions();
  const [detecting, setDetecting] = useState(false);

  const detectAgain = async (): Promise<void> => {
    setDetecting(true);
    try {
      await detectSystemBinaries();
    } catch (error) {
      console.error('System detection of ffmpeg failed:', error);
    } finally {
      setDetecting(false);
    }
  };

  return (
    <SettingsGroup title="Advanced">
      {rowMatches(query, ADVANCED_SECTION, FFMPEG_ROW) && (
        <BinaryStatusRow name="ffmpeg" status={status?.ffmpeg} />
      )}
      {rowMatches(query, ADVANCED_SECTION, FFPROBE_ROW) && (
        <BinaryStatusRow name="ffprobe" status={status?.ffprobe} />
      )}
      {rowMatches(query, ADVANCED_SECTION, DETECT_ROW) && (
        <SettingsRow
          label="System install"
          hint="looks for an installed copy on this computer"
        >
          <Button
            size="sm"
            disabled={detecting || status === undefined}
            onClick={() => void detectAgain()}
          >
            Detect again
          </Button>
        </SettingsRow>
      )}
    </SettingsGroup>
  );
};

/** The Advanced section's registration (see `settings-section.ts`). */
export const ADVANCED_SECTION = {
  id: 'advanced',
  label: 'Advanced',
  rows: [FFMPEG_ROW, FFPROBE_ROW, DETECT_ROW],
  alsoMatches: [
    'binary',
    'binaries',
    'ffmpeg',
    'ffprobe',
    'homebrew',
    'detect',
    'executable',
  ],
  View: SettingsAdvanced,
} as const;
