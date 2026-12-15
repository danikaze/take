import { clsx } from 'clsx';
import type { FC, MouseEvent, ReactNode } from 'react';

import { Button } from '@renderer/components/ui/button';
import {
  DetailLine,
  type MediaDetails,
} from '@renderer/components/ui/detail-line';
import {
  AttachmentStreamIcon,
  AudioStreamIcon,
  EditIcon,
  ExtractIcon,
  InfoIcon,
  LanguageFlag,
  RemoveIcon,
  SubtitleStreamIcon,
  VideoStreamIcon,
} from '@renderer/components/ui/icons';
import type { IconProps } from '@renderer/components/ui/icons';
import { Tag } from '@renderer/components/ui/tag';
import { Tooltip } from '@renderer/components/ui/tooltip';
import { TooltipIcon } from '@renderer/components/ui/tooltip-icon';
import type {
  StreamDescriptor,
  StreamStagedState,
  StreamType,
} from '@shared/media';
import { formatCodec } from '@shared/utils/format';

/**
 * Why a row's "extract to file" action is DISABLED rather than hidden: the
 * action exists for the stream kind, but can't run for this stream yet —
 * `not-text-subtitle` is a bitmap (or unknown-codec) subtitle stream, which
 * the extract action can't write until it learns those file formats. The
 * button stays visible, disabled, with the reason as its tooltip.
 */
export type ExtractBlockedReason = 'not-text-subtitle';

/** The disabled extract button's tooltip per {@link ExtractBlockedReason}. */
const EXTRACT_BLOCKED_COPY: Record<ExtractBlockedReason, string> = {
  'not-text-subtitle': "Bitmap subtitles can't be extracted yet",
};

/**
 * The per-type icon shown in the row's type tag — the same icons as the
 * panel's filter chips, so the two visuals read as one system. The tag keeps
 * its per-type background color; the icon replaces the too-explicit text.
 */
const STREAM_TYPE_ICONS: Record<StreamType, FC<IconProps>> = {
  video: VideoStreamIcon,
  audio: AudioStreamIcon,
  subtitle: SubtitleStreamIcon,
  attachment: AttachmentStreamIcon,
};

/**
 * Maps a stream's parsed atoms to the {@link MediaDetails} of its details
 * line, switching on the stream type. Formatting and ordering live in
 * {@link DetailLine} — data stays typed all the way to the renderer.
 */
function streamDetails(stream: StreamDescriptor): MediaDetails {
  switch (stream.type) {
    case 'video':
      return {
        resolution:
          stream.width !== undefined && stream.height !== undefined
            ? [stream.width, stream.height]
            : undefined,
        frameRate: stream.frameRate,
      };
    case 'audio':
      return {
        channelLayout: stream.channelLayout,
        sampleRate: stream.sampleRate,
        bitrate: stream.bitrate,
      };
    case 'subtitle':
      return { cueCount: stream.cueCount, cuesEdited: stream.cuesEdited };
    case 'attachment':
      return { fileName: stream.fileName, mimeType: stream.mimeType };
  }
}

/**
 * Props for {@link StreamListItem}. Each action callback gates its button:
 * an omitted callback hides that action — how a parent keeps a
 * not-yet-implemented action (e.g. "edit metadata" until metadata editing
 * exists) off the row without the component knowing why.
 */
export type StreamListItemProps = {
  /** The stream to display ({@link StreamDescriptor}). */
  stream: StreamDescriptor;
  /** Highlights the row as the current selection. */
  selected?: boolean;
  /** Reorder grip displayed in the stream-number slot. */
  reorderGrip?: ReactNode;
  /** Keeps the grip visible while the row is moving. */
  reordering?: boolean;
  /** Uses the Timeline’s secondary track color when selected. */
  secondaryTrack?: boolean;
  /** Staged-change state; alters the row's visuals (see the type's docs). */
  staged?: StreamStagedState;
  /** Called when the row is clicked. Ignored for read-only streams. */
  onSelect?: (event: MouseEvent<HTMLDivElement>) => void;
  /** Opens stream details. */
  onInfo?: () => void;
  /** Called by the row's "edit metadata" action; omitted = hidden. */
  onEdit?: () => void;
  /** Called by the row's "extract to file" action; omitted = hidden. */
  onExtract?: (start: boolean) => void;
  /**
   * Renders the extract action DISABLED, with this reason as its tooltip
   * (see {@link ExtractBlockedReason}). Only meaningful with `onExtract`.
   */
  extractBlocked?: ExtractBlockedReason;
  /** Index of the first subtitle stream with the same cues. */
  duplicateOf?: number;
  /** Called by the row's "stage removal" action; omitted = hidden. */
  onRemove?: () => void;
};

/** Swallows clicks so row actions don't also trigger the row's `onSelect`. */
function stopPropagation(event: MouseEvent): void {
  event.stopPropagation();
}

/**
 * One row of the Streams panel: index, type tag, codec/language/title with
 * flag tags, a muted details line formatted from the stream's typed fields,
 * and hover-revealed actions (edit, extract, stage removal). Visual states
 * cover selection, staged add/removal, and read-only attachments.
 *
 * @param props - {@link StreamListItemProps}.
 * @returns The rendered stream row.
 */
export const StreamListItem: FC<StreamListItemProps> = ({
  stream,
  selected,
  reorderGrip,
  reordering,
  secondaryTrack,
  staged,
  onSelect,
  onInfo,
  onEdit,
  onExtract,
  extractBlocked,
  duplicateOf,
  onRemove,
}) => {
  const interactive = !stream.readonly;
  const duplicated = duplicateOf !== undefined;
  const secondarySelected = selected && secondaryTrack;
  const TypeIcon = STREAM_TYPE_ICONS[stream.type];

  return (
    <div
      data-stream-index={stream.index}
      onClick={interactive ? onSelect : undefined}
      className={clsx(
        'group flex min-h-12 items-center gap-2 border-b border-l-3 border-b-line-soft px-2.5 py-1.5',
        selected
          ? secondarySelected
            ? 'border-l-secondary-track'
            : 'border-l-accent'
          : staged === 'added'
            ? 'border-l-ok'
            : 'border-l-transparent',
        secondarySelected
          ? 'bg-secondary-track-soft'
          : duplicated
            ? selected
              ? 'bg-danger-soft'
              : 'bg-danger-soft/60 hover:bg-danger-soft'
            : selected
              ? 'bg-accent-soft/50 hover:bg-accent-soft'
              : interactive && 'hover:bg-app',
        interactive ? 'cursor-pointer' : 'opacity-55',
        staged === 'removed' && 'opacity-45'
      )}
    >
      <span className="relative flex h-6 w-6 flex-none items-center font-mono text-[11px] text-ink-soft">
        {reorderGrip && (
          <span
            className={clsx(
              'peer absolute inset-0',
              !reordering &&
                'opacity-0 group-hover:opacity-100 has-focus-visible:opacity-100'
            )}
          >
            {reorderGrip}
          </span>
        )}
        <span
          className={
            reorderGrip
              ? clsx(
                  'pointer-events-none group-hover:opacity-0 peer-has-focus-visible:opacity-0',
                  reordering && 'opacity-0'
                )
              : undefined
          }
        >
          #{stream.index}
        </span>
      </span>
      <Tag variant={stream.type}>
        <TypeIcon size={13} title={`${stream.type} stream`} />
      </Tag>
      <span
        className={clsx(
          'min-w-0 flex-1',
          staged === 'removed' && 'line-through'
        )}
      >
        {/* Single line by design: the TITLE absorbs any space shortage by
            truncating (min-w-0), so revealing the hover actions never wraps
            the row onto a second line or changes its height. */}
        <span className="flex items-center gap-1.5 overflow-hidden text-xs text-ink">
          <b>{formatCodec(stream.codec)}</b>
          {stream.language && (
            <span className="inline-flex shrink-0 items-center gap-1 text-ink-soft">
              <LanguageFlag
                code={stream.language}
                streamTitle={stream.title}
                size={15}
                className="translate-y-px"
              />
              <span>{stream.language}</span>
            </span>
          )}
          {stream.title && (
            <span className="min-w-0 truncate">{stream.title}</span>
          )}
          {duplicateOf !== undefined && (
            <TooltipIcon
              className="shrink-0"
              label="Duplicate subtitle"
              tone="danger"
            >
              This subtitle is duplicated. It matches stream #{duplicateOf}.
            </TooltipIcon>
          )}
          {stream.flags?.map((flag) => (
            <Tag key={flag}>{flagLabel(flag)}</Tag>
          ))}
          {staged === 'added' && <Tag className="text-ok">staged</Tag>}
          {stream.readonly && <Tag>read-only</Tag>}
        </span>
        <DetailLine
          details={streamDetails(stream)}
          className="block truncate text-[11px]"
        />
      </span>
      {(onInfo || (interactive && (onEdit ?? onExtract ?? onRemove))) && (
        <span
          onClick={stopPropagation}
          className={clsx(
            'ml-auto flex-none gap-1 group-hover:flex',
            selected ? 'flex' : 'hidden'
          )}
        >
          {onInfo && (
            <Tooltip content="Stream info" align="end">
              <Button size="sm" square ariaLabel="Stream info" onClick={onInfo}>
                <InfoIcon size={13} />
              </Button>
            </Tooltip>
          )}
          {interactive && onEdit && (
            <Tooltip content="Edit this stream's metadata" align="end">
              <Button size="sm" square onClick={onEdit}>
                <EditIcon size={13} title="Edit metadata" />
              </Button>
            </Tooltip>
          )}
          {interactive && onExtract && (
            <Tooltip
              content={
                extractBlocked ? (
                  EXTRACT_BLOCKED_COPY[extractBlocked]
                ) : (
                  <>
                    Extract this stream to its own file
                    <br />
                    Ctrl+click to start instead of queue the job
                  </>
                )
              }
              align="end"
            >
              <Button
                size="sm"
                square
                disabled={extractBlocked !== undefined}
                ariaLabel="Extract to file"
                onClick={(event) => onExtract(event.ctrlKey)}
              >
                <ExtractIcon size={13} />
              </Button>
            </Tooltip>
          )}
          {interactive && onRemove && (
            <Tooltip content="Stage this stream for removal" align="end">
              <Button variant="danger" size="sm" square onClick={onRemove}>
                <RemoveIcon size={13} title="Stage removal" />
              </Button>
            </Tooltip>
          )}
        </span>
      )}
    </div>
  );
};

function flagLabel(flag: string): string {
  if (flag === 'comment') return 'commentary';
  if (flag === 'hearing_impaired') return 'sdh';
  return flag.replaceAll('_', ' ');
}
