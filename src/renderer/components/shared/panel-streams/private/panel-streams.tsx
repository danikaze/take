import type { FC } from 'react';

import { StreamListItem } from '@renderer/components/shared/stream-list-item';
import { Button } from '@renderer/components/ui/button';
import { Card } from '@renderer/components/ui/card';
import { FilterChip } from '@renderer/components/ui/filter-chip';
import {
  AddIcon,
  AudioStreamIcon,
  SubtitleStreamIcon,
  VideoStreamIcon,
} from '@renderer/components/ui/icons';
import { Tooltip } from '@renderer/components/ui/tooltip';
import type {
  StreamDescriptor,
  StreamStagedState,
} from '@renderer/shared/media';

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
};

/** Props for {@link PanelStreams}. */
export type PanelStreamsProps = {
  /** The streams of the loaded file, with their staged states. */
  items: readonly PanelStreamsItem[];
  /** Index of the selected stream (highlighted row), if any. */
  selectedIndex?: number;
  /** Active type filter. Defaults to `all`. */
  filter?: StreamFilter;
  /** Called with the target filter when a filter chip is clicked. */
  onFilterChange?: (filter: StreamFilter) => void;
  /** Called when the "+ Add" button is clicked; omitted = the button is hidden. */
  onAddStream?: () => void;
  /** Called with the stream index when a row is clicked. */
  onSelectStream?: (index: number) => void;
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

/**
 * The Streams panel of the Workspace screen: filterable list of the loaded
 * file's streams with an "+ Add" action, rendered as {@link StreamListItem}
 * rows. Purely presentational — selection, filter, and staged states are
 * owned by the caller.
 *
 * @param props - {@link PanelStreamsProps}.
 * @returns The rendered panel.
 */
export const PanelStreams: FC<PanelStreamsProps> = ({
  items,
  selectedIndex,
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
        {visible.length === 0 ? (
          <p className="px-3 py-4 text-xs text-ink-soft">
            No streams match the current filter.
          </p>
        ) : (
          visible.map(({ stream, staged }) => (
            <StreamListItem
              key={stream.index}
              stream={stream}
              staged={staged}
              selected={stream.index === selectedIndex}
              onSelect={() => onSelectStream?.(stream.index)}
              onEdit={
                onEditStream ? () => onEditStream(stream.index) : undefined
              }
              onExtract={
                onExtractStream
                  ? () => onExtractStream(stream.index)
                  : undefined
              }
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
