import type {
  BitsPerSecond,
  Bytes,
  FramesPerSecond,
  Hertz,
  Milliseconds,
  Pixels,
} from '@shared/types';

/**
 * Media data types shared by every side of the app: files, streams, and
 * subtitle cues — structured fields only, never preformatted strings (see
 * "Conventions" in AGENTS.md). The main process fills them (ffprobe, `fs`),
 * the renderer displays them and hands them back inside job inputs
 * (`@shared/jobs`). Graduated from `src/renderer/shared` in roadmap 5.7;
 * fields still grow as the real probe lands.
 */

/**
 * A file described by structured metadata. `path` is the file's identity for
 * the main process; the rest is "the data its details line is formatted
 * from" — every component that displays a file (top bar chip, status bar,
 * job cards, …) accepts this type and renders it through `ui/file-info`, so
 * the formatting is consistent everywhere. All detail fields are optional:
 * callers pass what they have, and only that is shown.
 */
export type FileDescriptor = {
  /**
   * The path the file was opened from — absolute once it came through the
   * main process (the OS picker, a probe) or the preload's path lookup for a
   * dropped `File` (roadmap 5.9). Until that lookup lands, a dropped file
   * carries a synthetic, per-drop-unique stand-in here (a synthetic `File`,
   * like the e2e drop helper's, has no OS path at all) — unique so two drops
   * of same-named files never collide as one "source" for job dedup/staged
   * marks. Main treats it as untrusted input.
   */
  path: string;
  /** File name without directories (e.g. `sample.mkv`) — the last segment of `path`. */
  name: string;
  /** Container/format label (e.g. `mkv`, `matroska`). */
  container?: string;
  /** Media duration; shown as `m:ss` (or `h:mm:ss` from one hour up). */
  duration?: Milliseconds;
  /** File size; shown human-readable (e.g. `356 MB`). */
  size?: Bytes;
};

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
 * A media stream described by structured metadata — the shape every
 * stream-displaying component and state atom works with, discriminated on
 * `type`. Grows fields as the real ffprobe mapping needs them.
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
 * for inclusion, `removed` one staged for removal. Staged changes are exactly
 * the pending jobs — see "State management" in AGENTS.md.
 */
export type StreamStagedState = 'added' | 'removed';

/**
 * One subtitle cue: a time range and its text. The shape used by the cue
 * table, the timeline, the subtitle panel, the subtitle-editing state, and
 * the main process's subtitle reads. Times are milliseconds, matching the
 * precision of `srt` and other subtitle formats.
 */
export type SubtitleCue = {
  /** When the cue appears. */
  start: Milliseconds;
  /** When the cue disappears. */
  end: Milliseconds;
  /** The cue's text (may contain newlines). */
  text: string;
};

/** Every {@link StreamType}, for runtime checks. */
export const STREAM_TYPES = [
  'video',
  'audio',
  'subtitle',
  'attachment',
] as const satisfies readonly StreamType[];

/** Whether an unknown value is a non-null object. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/**
 * Whether an untrusted value carries a {@link FileDescriptor}'s REQUIRED
 * fields (a non-empty `path`, a `name`) — the guard main runs on IPC
 * arguments before touching a file. The optional detail fields are display
 * data and are not checked.
 *
 * @param value - The candidate (an IPC argument).
 * @returns `true` when `value` can be used as a file descriptor.
 */
export function isFileDescriptor(value: unknown): value is FileDescriptor {
  return (
    isRecord(value) &&
    typeof value.path === 'string' &&
    value.path !== '' &&
    typeof value.name === 'string'
  );
}

/**
 * Whether an untrusted value carries a {@link StreamDescriptor}'s REQUIRED
 * fields (an integer `index`, a known `type`, a `codec`) — see
 * {@link isFileDescriptor}.
 *
 * @param value - The candidate (an IPC argument).
 * @returns `true` when `value` can be used as a stream descriptor.
 */
export function isStreamDescriptor(value: unknown): value is StreamDescriptor {
  return (
    isRecord(value) &&
    Number.isInteger(value.index) &&
    typeof value.type === 'string' &&
    (STREAM_TYPES as readonly string[]).includes(value.type) &&
    typeof value.codec === 'string'
  );
}
