import type {
  BitsPerSecond,
  Bytes,
  FramesPerSecond,
  Hertz,
  Milliseconds,
  Pixels,
} from '@shared/types';

/**
 * Renderer-wide media data types: files, streams, and subtitle cues as the
 * UI consumes them — structured fields only, never preformatted strings (see
 * "Conventions" in AGENTS.md). Mock-UI stand-ins for the real ffprobe-derived
 * contract types arriving with the jobs API (roadmap step 5); they live in
 * `src/renderer/shared` (not `src/shared`) until that contract exists.
 */

/**
 * A file described by structured metadata. The single source of truth for
 * "a file plus the data its details line is formatted from" — every component
 * that displays a file (top bar chip, status bar, …) accepts this type and
 * renders it through `ui/file-info`, so the formatting is consistent
 * everywhere. All detail fields are optional: callers pass what they have,
 * and only that is shown.
 */
export type FileDescriptor = {
  /** File name, with or without a path (e.g. `sample.mkv`). */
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
 * `type`. Mock-UI stand-in for the real ffprobe-derived types that arrive
 * with the jobs API (roadmap step 5); grows fields as needed until then.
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
 * table, the timeline, the subtitle panel, and the subtitle-editing state —
 * the mock-UI stand-in for the parsed-subtitle types arriving with the real
 * actions. Times are milliseconds, matching the precision of `srt` and other
 * subtitle formats.
 */
export type SubtitleCue = {
  /** When the cue appears. */
  start: Milliseconds;
  /** When the cue disappears. */
  end: Milliseconds;
  /** The cue's text (may contain newlines). */
  text: string;
};
