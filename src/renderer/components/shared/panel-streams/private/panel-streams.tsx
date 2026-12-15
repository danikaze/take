import { useEffect, useRef, useState } from 'react';
import type { FC, ReactNode } from 'react';

import { StreamListItem } from '@renderer/components/shared/stream-list-item';
import type {
  ExtractBlockedReason,
  StreamListItemProps,
} from '@renderer/components/shared/stream-list-item';
import { Button } from '@renderer/components/ui/button';
import { Card } from '@renderer/components/ui/card';
import { Code } from '@renderer/components/ui/code';
import {
  AddIcon,
  AudioStreamIcon,
  ExtractIcon,
  MergeIcon,
  SubtitleStreamIcon,
  VideoStreamIcon,
} from '@renderer/components/ui/icons';
import { Select } from '@renderer/components/ui/select';
import type { SelectOption } from '@renderer/components/ui/select';
import { Spinner } from '@renderer/components/ui/spinner';
import { Tooltip } from '@renderer/components/ui/tooltip';
import type {
  EditedOutputFormat,
  MediaQueryErrorKind,
  StreamSizeMode,
} from '@shared/api';
import type { StreamMetadataEdit } from '@shared/jobs';
import { canReorderStreamRow, moveStreamRows } from '@shared/media';
import type {
  FileDescriptor,
  StreamDescriptor,
  StreamStagedState,
} from '@shared/media';
import { fileExtension } from '@shared/utils/file-path';

import { SortableStreamRow, StreamDropList } from './sortable-stream-row';
import { StreamInfoDialog } from './stream-info-dialog';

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
  /** Prevents reordering an addition already admitted to the queue. */
  reorderBlocked?: boolean;
  /** Disables the row's extract action with this reason (see {@link ExtractBlockedReason}). */
  extractBlocked?: ExtractBlockedReason;
  /** Index of the first subtitle stream with the same cues. */
  duplicateOf?: number;
};

/** Props for {@link PanelStreams}. */
export type PanelStreamsProps = {
  /** The streams of the loaded file, with their staged states. */
  items: readonly PanelStreamsItem[];
  file?: FileDescriptor;
  outputFormat?: EditedOutputFormat;
  streamSizeMode?: StreamSizeMode;
  preferredLanguages?: readonly string[];
  getStreamSize?: (
    path: string,
    index: number,
    startScan: boolean,
    signal: AbortSignal,
    onProgress: (size: FileDescriptor['size']) => void
  ) => Promise<FileDescriptor['size']>;
  onSaveStreamMetadata?: (
    index: number,
    edit: Omit<StreamMetadataEdit, 'target'>
  ) => Promise<void>;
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
  /** Called by the "Set up ffmpeg" action (opens Settings → FFmpeg); omitted = no button. */
  onSetUpFfmpeg?: () => void;
  /** Indices of the selected streams (highlighted rows). */
  selectedIndices?: readonly number[];
  /** Selected subtitle row that matches the Timeline’s second track. */
  secondarySubtitleIndex?: number;
  /** Enables bulk extraction when every selected stream can be extracted. */
  canExtractSelectedStreams?: boolean;
  /** Stages one extraction per selected stream. */
  onExtractSelectedStreams?: (start: boolean) => void;
  /** Enables merging when the selected subtitles have usable cues. */
  canMergeSelectedSubtitles?: boolean;
  /** Whether Merge is waiting for the selected cues to load. */
  loadingMergeSelection?: boolean;
  /** Stages one merged subtitle from the selection. */
  onMergeSelectedSubtitles?: (start: boolean) => void;
  /** Active type filter. Defaults to `all`. */
  filter?: StreamFilter;
  beforeFilter?: ReactNode;
  /** Called when a filter is selected. */
  onFilterChange?: (filter: StreamFilter) => void;
  /** Called when the "+ Add" button is clicked; omitted = the button is hidden. */
  onAddStream?: () => void;
  /** Stages the preferred order and metadata changes. */
  onOrganizeStreams?: (start: boolean) => void;
  organizeDisabledReason?: string;
  /** Called with the stream index when a row is clicked. */
  onSelectStream?: (index: number, additive: boolean) => void;
  /** Called with the stream index by a row's "edit metadata" action; omitted = the action is hidden on every row. */
  onEditStream?: (index: number) => void;
  /** Called with the stream index by a row's "extract to file" action; omitted = hidden. */
  onExtractStream?: (index: number, start: boolean) => void;
  /** Called with the stream index by a row's "stage removal" action; omitted = hidden. */
  onRemoveStream?: (index: number) => void;
  /** Moves one or more same-type streams to the target stream. */
  onReorderStreams?: (from: number, to: number, drag?: boolean) => void;
};

/** The Streams filter options and their type icons. */
const TYPE_FILTERS: readonly SelectOption<StreamFilter>[] = [
  { value: 'all', label: 'All' },
  {
    value: 'video',
    label: 'Video streams',
    icon: <VideoStreamIcon size={13} />,
  },
  {
    value: 'audio',
    label: 'Audio streams',
    icon: <AudioStreamIcon size={13} />,
  },
  {
    value: 'subtitle',
    label: 'Subtitle streams',
    icon: <SubtitleStreamIcon size={13} />,
  },
];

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
  file,
  outputFormat = 'source',
  streamSizeMode = 'on-click',
  preferredLanguages,
  getStreamSize,
  onSaveStreamMetadata,
  loading,
  probeError,
  onSetUpFfmpeg,
  selectedIndices = [],
  secondarySubtitleIndex,
  canExtractSelectedStreams,
  onExtractSelectedStreams,
  canMergeSelectedSubtitles,
  loadingMergeSelection,
  onMergeSelectedSubtitles,
  filter = 'all',
  beforeFilter,
  onFilterChange,
  onAddStream,
  onOrganizeStreams,
  organizeDisabledReason,
  onSelectStream,
  onEditStream,
  onExtractStream,
  onRemoveStream,
  onReorderStreams,
}) => {
  const visible = items.filter(
    ({ stream }) => filter === 'all' || stream.type === filter
  );

  const [drag, setDrag] = useState<{ from: number; to: number }>();
  const [inspection, setInspection] = useState<{
    item: PanelStreamsItem;
    path?: string;
    size?: FileDescriptor['size'];
    sizeRequested: boolean;
    loadingSize: boolean;
  }>();
  const inspectionRequest = useRef<AbortController | undefined>(undefined);
  const path = file?.path;
  const outputExtension =
    outputFormat === 'source'
      ? fileExtension(file?.name ?? '').toLowerCase()
      : outputFormat;
  useEffect(
    () => () => inspectionRequest.current?.abort(),
    [path, streamSizeMode]
  );
  const inspectedItem =
    inspection?.path === path ? inspection?.item : undefined;

  async function inspect(
    item: PanelStreamsItem,
    startScan: boolean
  ): Promise<void> {
    inspectionRequest.current?.abort();
    const request = new AbortController();
    inspectionRequest.current = request;
    const canReadSize = !!(path && getStreamSize && streamSizeMode !== 'never');
    setInspection({
      item,
      path,
      sizeRequested: startScan,
      loadingSize: startScan && canReadSize,
    });
    if (!canReadSize) return;
    const updateSize = (size: FileDescriptor['size'], loadingSize: boolean) => {
      if (request.signal.aborted) return;
      setInspection((previous) =>
        previous?.item === item ? { ...previous, size, loadingSize } : previous
      );
    };
    const size = await getStreamSize(
      path,
      item.stream.index,
      startScan,
      request.signal,
      (bytes) => updateSize(bytes, startScan || bytes !== undefined)
    ).catch(() => undefined);
    updateSize(size, false);
  }
  const preview = drag
    ? moveStreamRows(visible, selectedIndices, drag.from, drag.to)
    : visible;
  const positions = new Map(
    preview.map(({ stream }, position) => [stream.index, position])
  );

  const showMerge =
    selectedIndices.length >= 2 &&
    selectedIndices.every((index) =>
      items.some(
        ({ stream }) => stream.index === index && stream.type === 'subtitle'
      )
    );

  return (
    <Card
      title="Streams"
      flush
      actions={
        <>
          {beforeFilter}
          <Select
            aria-label={`Filter streams: ${TYPE_FILTERS.find(({ value }) => value === filter)?.label ?? 'All'}`}
            value={filter}
            options={TYPE_FILTERS}
            onChange={(value) => onFilterChange?.(value)}
            size="sm"
            compact
          />
          {selectedIndices.length >= 2 && onExtractSelectedStreams && (
            <Tooltip
              content={
                canExtractSelectedStreams ? (
                  <>
                    Extract every selected stream to its own file
                    <br />
                    Ctrl+click to start instead of queue the job
                  </>
                ) : (
                  'Select streams that support extraction'
                )
              }
              align="end"
            >
              <Button
                size="sm"
                square
                className="size-[22px]"
                disabled={!canExtractSelectedStreams}
                ariaLabel="Extract selected streams"
                onClick={(event) => onExtractSelectedStreams(event.ctrlKey)}
              >
                <ExtractIcon size={13} />
              </Button>
            </Tooltip>
          )}
          {showMerge && onMergeSelectedSubtitles && (
            <Tooltip
              content={
                canMergeSelectedSubtitles ? (
                  <>
                    Merge selected subtitles into a new track
                    <br />
                    Ctrl+click to start instead of queue the job
                  </>
                ) : loadingMergeSelection ? (
                  'Waiting for selected subtitle tracks to load'
                ) : (
                  'Merge requires readable text subtitle tracks with cues'
                )
              }
              align="end"
            >
              <Button
                size="sm"
                square
                className="size-[22px]"
                disabled={!canMergeSelectedSubtitles}
                ariaLabel="Merge selected subtitles"
                onClick={(event) => onMergeSelectedSubtitles(event.ctrlKey)}
              >
                <MergeIcon size={13} />
              </Button>
            </Tooltip>
          )}
          {onOrganizeStreams && (
            <Tooltip
              align="end"
              content={
                <>
                  Order audio and subtitles by preferred language. Settings can
                  also enable naming and purging.
                  <br />
                  {organizeDisabledReason ??
                    'Ctrl+click to start the jobs immediately.'}
                </>
              }
            >
              <Button
                size="sm"
                disabled={!!organizeDisabledReason}
                className={
                  organizeDisabledReason ? 'pointer-events-none' : undefined
                }
                onClick={(event) => onOrganizeStreams(event.ctrlKey)}
              >
                Organize
              </Button>
            </Tooltip>
          )}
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
          // CSS order previews the move while the native drag source keeps its DOM position.
          <StreamDropList
            onDragToSlot={(from, slot, commit) => {
              const to = visible[slot]?.stream.index;
              if (
                to === undefined ||
                moveStreamRows(visible, selectedIndices, from, to) === visible
              ) {
                setDrag(undefined);
              } else if (commit) {
                onReorderStreams?.(from, to, true);
              } else {
                setDrag((current) =>
                  current?.from === from && current.to === to
                    ? current
                    : { from, to }
                );
              }
            }}
          >
            {visible.map((item, index) => {
              const { stream, staged, extractBlocked, duplicateOf } = item;
              const position = positions.get(stream.index) ?? index;
              const row: StreamListItemProps = {
                stream,
                staged,
                onInfo: () =>
                  void inspect(
                    item,
                    streamSizeMode === 'on-open' || streamSizeMode === 'always'
                  ),
                selected: selectedIndices.includes(stream.index),
                secondaryTrack: stream.index === secondarySubtitleIndex,
                onSelect: (event) =>
                  onSelectStream?.(stream.index, event.ctrlKey),
                onEdit: onEditStream
                  ? () => onEditStream(stream.index)
                  : undefined,
                onExtract: onExtractStream
                  ? (start) => onExtractStream(stream.index, start)
                  : undefined,
                extractBlocked,
                duplicateOf,
                onRemove: onRemoveStream
                  ? () => onRemoveStream(stream.index)
                  : undefined,
              };
              if (onReorderStreams && canReorderStreamRow(item)) {
                const peers = visible.filter(
                  (item) =>
                    canReorderStreamRow(item) &&
                    item.stream.type === stream.type
                );
                if (peers.length > 1) {
                  const peerPosition = peers.findIndex(
                    (item) => item.stream.index === stream.index
                  );
                  return (
                    <SortableStreamRow
                      key={stream.index}
                      {...row}
                      position={position}
                      onDragEnd={() => setDrag(undefined)}
                      onReorder={onReorderStreams}
                      previous={peers[peerPosition - 1]?.stream.index}
                      next={peers[peerPosition + 1]?.stream.index}
                    />
                  );
                }
              }
              return (
                <div key={stream.index} style={{ order: position }}>
                  <StreamListItem {...row} />
                </div>
              );
            })}
          </StreamDropList>
        )}
      </div>
      {inspectedItem && (
        <StreamInfoDialog
          preferredLanguages={preferredLanguages}
          stream={inspectedItem.stream}
          outputExtension={outputExtension}
          size={inspection?.size}
          showSize={streamSizeMode !== 'never'}
          loadingSize={inspection?.loadingSize}
          onMeasureSize={
            streamSizeMode === 'on-click' &&
            path &&
            getStreamSize &&
            !inspection?.sizeRequested
              ? () => void inspect(inspectedItem, true)
              : undefined
          }
          stagedAddition={inspectedItem.staged === 'added'}
          totalBitrate={file?.bitrate}
          onSave={
            onSaveStreamMetadata &&
            inspectedItem.staged !== 'removed' &&
            !inspectedItem.reorderBlocked
              ? (edit) => onSaveStreamMetadata(inspectedItem.stream.index, edit)
              : undefined
          }
          onClose={() => {
            inspectionRequest.current?.abort();
            setInspection(undefined);
          }}
        />
      )}
    </Card>
  );
};
