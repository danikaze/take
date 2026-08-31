import { clsx } from 'clsx';
import type { FC, MouseEvent } from 'react';

import { Button } from '@renderer/components/ui/button';
import {
  DetailLine,
  type MediaDetails,
} from '@renderer/components/ui/detail-line';
import {
  EditIcon,
  ExtractIcon,
  RemoveIcon,
} from '@renderer/components/ui/icons';
import { Tag } from '@renderer/components/ui/tag';
import type {
  BitsPerSecond,
  FramesPerSecond,
  Hertz,
  Pixels,
} from '@shared/types';

/**
 * Fields common to every {@link StreamDescriptor} variant. Each variant adds
 * its own `type` discriminant plus the detail fields ffprobe reports for that
 * kind of stream — one field per parseable atom, never a preformatted string
 * (see "Conventions" in AGENTS.md).
 */
type StreamDescriptorBase = {
  /** Stream index within the container (ffmpeg `-map 0:<index>`). */
  index: number;
  /** Codec name (e.g. `h264`, `aac`, `srt`). */
  codec: string;
  /** ISO 639 language code (e.g. `jpn`); omitted when not tagged. */
  language?: string;
  /** Human-readable stream title (e.g. `Japanese 5.1`). */
  title?: string;
  /** Container flags shown as tags (e.g. `default`, `forced`). */
  flags?: readonly string[];
  /**
   * Read-only streams (attachments: fonts, cover art) are kept as-is in
   * outputs but excluded from editing: dimmed, not selectable, no actions.
   */
  readonly?: boolean;
};

/** {@link StreamDescriptor} variant: a video stream. */
export type VideoStreamDescriptor = StreamDescriptorBase & {
  /** Discriminant. */
  type: 'video';
  /** Frame width; shown as `1920×1080` together with `height`. */
  width?: Pixels;
  /** Frame height; only shown when `width` is also present. */
  height?: Pixels;
  /** Frame rate; shown as `23.976 fps`. */
  frameRate?: FramesPerSecond;
};

/** {@link StreamDescriptor} variant: an audio stream. */
export type AudioStreamDescriptor = StreamDescriptorBase & {
  /** Discriminant. */
  type: 'audio';
  /** Channel layout label as ffprobe reports it (e.g. `5.1`, `stereo`). */
  channelLayout?: string;
  /** Sample rate; shown in kHz (e.g. `48 kHz`). */
  sampleRate?: Hertz;
  /** Bit rate; shown in kb/s or Mb/s (e.g. `320 kb/s`). */
  bitrate?: BitsPerSecond;
};

/** {@link StreamDescriptor} variant: a subtitle stream. */
export type SubtitleStreamDescriptor = StreamDescriptorBase & {
  /** Discriminant. */
  type: 'subtitle';
  /** Number of cues; shown as `498 cues`. */
  cueCount?: number;
};

/** {@link StreamDescriptor} variant: an attachment (font, cover art, …). */
export type AttachmentStreamDescriptor = StreamDescriptorBase & {
  /** Discriminant. */
  type: 'attachment';
  /** Attached file name, from the container tags (e.g. `OpenSans-Bold.ttf`). */
  fileName?: string;
  /** MIME type, from the container tags (e.g. `application/x-truetype-font`). */
  mimeType?: string;
};

/**
 * A media stream described by structured metadata — the presentational shape
 * every stream-displaying component accepts, discriminated on `type`. Mock-UI
 * stand-in for the real ffprobe-derived types that arrive with the jobs API
 * (roadmap step 5); grows fields as needed until then.
 */
export type StreamDescriptor =
  | VideoStreamDescriptor
  | AudioStreamDescriptor
  | SubtitleStreamDescriptor
  | AttachmentStreamDescriptor;

/** Kind of media stream — the {@link StreamDescriptor} discriminant values. */
export type StreamType = StreamDescriptor['type'];

/**
 * Staged (not yet applied) change on a stream: `added` marks a stream staged
 * for inclusion, `removed` one staged for removal.
 */
export type StreamStagedState = 'added' | 'removed';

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
      return { cueCount: stream.cueCount };
    case 'attachment':
      return { fileName: stream.fileName, mimeType: stream.mimeType };
  }
}

/** Props for {@link StreamListItem}. */
export type StreamListItemProps = {
  /** The stream to display ({@link StreamDescriptor}). */
  stream: StreamDescriptor;
  /** Highlights the row as the current selection. */
  selected?: boolean;
  /** Staged-change state; alters the row's visuals (see the type's docs). */
  staged?: StreamStagedState;
  /** Called when the row is clicked. Ignored for read-only streams. */
  onSelect?: () => void;
  /** Called by the row's "edit metadata" action. */
  onEdit?: () => void;
  /** Called by the row's "extract to file" action. */
  onExtract?: () => void;
  /** Called by the row's "stage removal" action. */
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
  staged,
  onSelect,
  onEdit,
  onExtract,
  onRemove,
}) => {
  const interactive = !stream.readonly;

  return (
    <div
      onClick={interactive ? onSelect : undefined}
      className={clsx(
        'group flex items-center gap-2 border-b border-l-3 border-b-line-soft px-2.5 py-1.5',
        selected
          ? 'border-l-accent bg-accent-soft'
          : staged === 'added'
            ? 'border-l-ok'
            : 'border-l-transparent',
        interactive ? 'cursor-pointer hover:bg-app' : 'opacity-55',
        staged === 'removed' && 'opacity-45'
      )}
    >
      <span className="w-6 flex-none font-mono text-[11px] text-ink-soft">
        #{stream.index}
      </span>
      <Tag variant={stream.type}>{stream.type}</Tag>
      <span
        className={clsx(
          'min-w-0 flex-1',
          staged === 'removed' && 'line-through'
        )}
      >
        <span className="flex flex-wrap items-center gap-1.5 text-xs text-ink">
          <b>{stream.codec}</b>
          {stream.language && (
            <span className="text-ink-soft">{stream.language}</span>
          )}
          {stream.title}
          {stream.flags?.map((flag) => (
            <Tag key={flag}>{flag}</Tag>
          ))}
          {staged === 'added' && <Tag className="text-ok">staged</Tag>}
          {stream.readonly && <Tag>read-only</Tag>}
        </span>
        <DetailLine
          details={streamDetails(stream)}
          className="block truncate text-[11px]"
        />
      </span>
      {interactive && (
        <span
          onClick={stopPropagation}
          className={clsx(
            'ml-auto flex-none gap-1 group-hover:flex',
            selected ? 'flex' : 'hidden'
          )}
        >
          <Button size="sm" title="Edit metadata (staged)" onClick={onEdit}>
            <EditIcon size={13} />
          </Button>
          <Button size="sm" title="Extract to file (job)" onClick={onExtract}>
            <ExtractIcon size={13} />
          </Button>
          <Button
            variant="danger"
            size="sm"
            title="Stage removal"
            onClick={onRemove}
          >
            <RemoveIcon size={13} />
          </Button>
        </span>
      )}
    </div>
  );
};
