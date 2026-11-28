import type { FC } from 'react';

import { StreamListItem } from '@renderer/components/shared/stream-list-item';
import type { ExtractBlockedReason } from '@renderer/components/shared/stream-list-item';
import { Button } from '@renderer/components/ui/button';
import { Card } from '@renderer/components/ui/card';
import { Code } from '@renderer/components/ui/code';
import { FilterChip } from '@renderer/components/ui/filter-chip';
import {
  AddIcon,
  AudioStreamIcon,
  SubtitleStreamIcon,
  VideoStreamIcon,
} from '@renderer/components/ui/icons';
import { Spinner } from '@renderer/components/ui/spinner';
import { Tooltip } from '@renderer/components/ui/tooltip';
import type { MediaQueryErrorKind } from '@shared/api';
import type { StreamDescriptor, StreamStagedState } from '@shared/media';

/**
 * Stream-type filter of the Streams panel. `all` also reveals read-only
 * attachment streams; the type filters show only their own kind.
 */
export type StreamFilter = 'all' | 'video' | 'audio' | 'subtitle';

/** One entry of the Streams panel: a stream plus its staged-change state. */
export type PanelStreamsItem = {
  /** The stream to list ({@link StreamDescriptor}). */
  stream: StreamDescriptor;
  /** Staged (not yet applied) change on this stream, if any. */
  staged?: StreamStagedState;
  /** Disables the row's extract action with this reason (see {@link ExtractBlockedReason}). */
  extractBlocked?: ExtractBlockedReason;
  /** Index of the first subtitle stream with the same cues. */
  duplicateOf?: number;
};

/** Props for {@link PanelStreams}. */
export type PanelStreamsProps = {
  /** The streams of the loaded file, with their staged states. */
  items: readonly PanelStreamsItem[];
  /**
   * The file is still being analyzed (the probe is running): the body shows
   * a loading state instead of the rows.
   */
  loading?: boolean;
  /**
   * The probe failed: the body shows the reason instead of the rows. For
   * `binary-unavailable` it also offers the "Set up ffmpeg" action when
   * `onSetUpFfmpeg` is given.
   */
  probeError?: MediaQueryErrorKind;
  /** Called by the "Set up ffmpeg" action (opens Settings → Advanced); omitted = no button. */
  onSetUpFfmpeg?: () => void;
  /** Index of the selected stream (highlighted row), if any. */
  selectedIndex?: number;
  /** The second selected subtitle row, if any. */
  secondarySelectedIndex?: number;
  /** Active type filter. Defaults to `all`. */
  filter?: StreamFilter;
  /** Called with the target filter when a filter chip is clicked. */
  onFilterChange?: (filter: StreamFilter) => void;
  /** Called when the "+ Add" button is clicked; omitted = the button is hidden. */
  onAddStream?: () => void;
  /** Called with the stream index when a row is clicked. */
  onSelectStream?: (index: number, additive: boolean) => void;
  /** Called with the stream index by a row's "edit metadata" action; omitted = the action is hidden on every row. */
  onEditStream?: (index: number) => void;
  /** Called with the stream index by a row's "extract to file" action; omitted = hidden. */
  onExtractStream?: (index: number) => void;
  /** Called with the stream index by a row's "stage removal" action; omitted = hidden. */
  onRemoveStream?: (index: number) => void;
};

/**
 * The type-filter chips: filter value, icon, tooltip, and the chip's tone
 * while the filter is enabled — the same color as the type's tag background
 * on the rows (video=accent, audio=ok, subtitle=warn), so chip and rows read
 * as one system; the icon stroke stays ink, like the selected "All" chip.
 */
const TYPE_FILTERS = [
  {
    filter: 'video',
    Icon: VideoStreamIcon,
    title: 'Video streams',
    tone: 'accent',
  },
  {
    filter: 'audio',
    Icon: AudioStreamIcon,
    title: 'Audio streams',
    tone: 'ok',
  },
  {
    filter: 'subtitle',
    Icon: SubtitleStreamIcon,
    title: 'Subtitle streams',
    tone: 'warn',
  },
] as const;

/** Props for {@link ProbeFailure}. */
type ProbeFailureProps = {
  /** Why the probe failed. */
  kind: MediaQueryErrorKind;
  /** The "Set up ffmpeg" action, for `binary-unavailable`. */
  onSetUpFfmpeg?: () => void;
};

/**
 * The panel body while the loaded file could not be analyzed: the reason,
 * and — when the reason is that no ffprobe resolves — the way to fix it
 * (roadmap 4.6's panel skeleton: header, message, "Set up ffmpeg").
 */
const ProbeFailure: FC<ProbeFailureProps> = ({ kind, onSetUpFfmpeg }) => {
  if (kind === 'binary-unavailable') {
    return (
      <div className="flex flex-col items-start gap-2 px-3 py-4 text-xs text-ink-soft">
        <p>
          <Code>ffprobe</Code> is not available, so the streams can't be listed.
        </p>
        {onSetUpFfmpeg && (
          <Button size="sm" variant="primary" onClick={onSetUpFfmpeg}>
            Set up ffmpeg
          </Button>
        )}
      </div>
    );
  }
  return (
    <p className="px-3 py-4 text-xs text-ink-soft">
      {PROBE_FAILURE_COPY[kind]}
    </p>
  );
};

/** The failure copy per probe error kind (`binary-unavailable` renders its own). */
const PROBE_FAILURE_COPY: Record<MediaQueryErrorKind, string> = {
  'binary-unavailable': '',
  'not-found': 'The file could not be found anymore.',
  'unreadable': 'This file could not be analyzed.',
  'timeout': 'Analyzing this file took too long.',
  'cancelled': 'Analyzing this file was cancelled.',
};

/**
 * The Streams panel of the Workspace screen: filterable list of the loaded
 * file's streams with an "+ Add" action, rendered as {@link StreamListItem}
 * rows — or, while the file is still being analyzed, a loading state, and
 * when it couldn't be, the reason (see {@link ProbeFailure}). Purely
 * presentational — selection, filter, staged states and the probe state are
 * owned by the caller.
 *
 * @param props - {@link PanelStreamsProps}.
 * @returns The rendered panel.
 */
export const PanelStreams: FC<PanelStreamsProps> = ({
  items,
  loading,
  probeError,
  onSetUpFfmpeg,
  selectedIndex,
  secondarySelectedIndex,
  filter = 'all',
  onFilterChange,
  onAddStream,
  onSelectStream,
  onEditStream,
  onExtractStream,
  onRemoveStream,
}) => {
  const visible = items.filter(
    ({ stream }) => filter === 'all' || stream.type === filter
  );

  return (
    <Card
      title="Streams"
      flush
      actions={
        <>
          <FilterChip
            selected={filter === 'all'}
            onClick={() => onFilterChange?.('all')}
          >
            All
          </FilterChip>
          {TYPE_FILTERS.map(({ filter: type, Icon, title, tone }) => (
            <Tooltip key={type} content={title} align="end">
              <FilterChip
                selected={filter === type}
                tone={tone}
                onClick={() => onFilterChange?.(type)}
              >
                <Icon size={13} title={title} />
              </FilterChip>
            </Tooltip>
          ))}
          {onAddStream && (
            <Button variant="primary" size="sm" onClick={onAddStream}>
              <AddIcon size={13} />
              Add
            </Button>
          )}
        </>
      }
    >
      <div className="min-h-0 flex-1 overflow-auto">
        {loading ? (
          <p className="flex items-center gap-2 px-3 py-4 text-xs text-ink-soft">
            <Spinner size={14} />
            Analyzing streams…
          </p>
        ) : probeError ? (
          <ProbeFailure kind={probeError} onSetUpFfmpeg={onSetUpFfmpeg} />
        ) : visible.length === 0 ? (
          <p className="px-3 py-4 text-xs text-ink-soft">
            No streams match the current filter.
          </p>
        ) : (
          visible.map(({ stream, staged, extractBlocked, duplicateOf }) => (
            <StreamListItem
              key={stream.index}
              stream={stream}
              staged={staged}
              selected={
                stream.index === selectedIndex ||
                stream.index === secondarySelectedIndex
              }
              onSelect={(event) =>
                onSelectStream?.(stream.index, event.ctrlKey)
              }
              onEdit={
                onEditStream ? () => onEditStream(stream.index) : undefined
              }
              onExtract={
                onExtractStream
                  ? () => onExtractStream(stream.index)
                  : undefined
              }
              extractBlocked={extractBlocked}
              duplicateOf={duplicateOf}
              onRemove={
                onRemoveStream ? () => onRemoveStream(stream.index) : undefined
              }
            />
          ))
        )}
      </div>
    </Card>
  );
};
