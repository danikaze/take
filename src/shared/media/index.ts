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
   * The file's absolute OS path — its identity for main, which validated it
   * when the file was opened (`media.open`, roadmap 5.9): a dropped `File`'s
   * path comes from the preload's lookup (`getPathForFile`), a picked file's
   * from the OS dialog. Only the demo fixtures carry a synthetic path
   * (`/demo/sample.mkv`, nothing on disk). Main treats it as untrusted input
   * whenever it comes back over IPC (a job's source).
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
  /** Average bitrate reported for the whole container. */
  bitrate?: BitsPerSecond;
  /**
   * How many streams the probe listed (data streams excluded) — where a
   * stream added by an edited copy lands in its numbering (roadmap 5.12);
   * filled by `media.probe`, absent for a file described by `fs.stat` alone.
   */
  streamCount?: number;
  /** Probed stream order and codecs used to plan remuxes into another container. */
  remuxStreams?: Pick<
    StreamDescriptor,
    'index' | 'type' | 'codec' | 'title' | 'flags'
  >[];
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
  /** Enabled FFmpeg dispositions (e.g. `default`, `forced`). */
  flags?: readonly string[];
  /** Original ffprobe stream fields for read-only inspection. */
  probeDetails?: Readonly<Record<string, unknown>>;
  /**
   * Read-only streams (attachments: fonts, cover art) are kept as-is in
   * outputs but excluded from selection and editing. Stream info is available.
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
  /** Frame rate; shown with up to two decimal places, e.g. `23.97 fps`. */
  frameRate?: FramesPerSecond;
};

/** {@link StreamDescriptor} variant: an audio stream. */
export type AudioStreamDescriptor = StreamDescriptorBase & {
  /** Discriminant. */
  type: 'audio';
  /** Channel layout label as ffprobe reports it (e.g. `5.1`, `stereo`). */
  channelLayout?: string;
  /** Number of channels (`2` for stereo, `6` for 5.1) — decides how the waveform is read. */
  channels?: number;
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
  /** Whether the workspace has staged cue changes. */
  cuesEdited?: boolean;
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

/** User-editable dispositions by track type. Structural flags stay untouched. */
export const EDITABLE_FLAGS = {
  video: ['default', 'original', 'comment'],
  audio: [
    'default',
    'original',
    'dub',
    'comment',
    'hearing_impaired',
    'visual_impaired',
    'clean_effects',
  ],
  subtitle: [
    'default',
    'forced',
    'original',
    'comment',
    'hearing_impaired',
    'captions',
    'descriptions',
  ],
  attachment: [],
} as const;

export type EditableFlag = (typeof EDITABLE_FLAGS)[StreamType][number];
export type FlagChanges = Partial<Record<EditableFlag, boolean>>;

type FlagOptions = {
  flags: readonly EditableFlag[];
  exclusive?: readonly EditableFlag[];
  autoDefault?: boolean;
  aliases?: Partial<Record<EditableFlag, EditableFlag>>;
};

/** Dispositions retained by the output muxer for this track, in display order. */
export function streamFlagOptions(
  extension: string,
  stream: Pick<StreamDescriptor, 'type' | 'codec'>
): FlagOptions {
  const { type, codec } = stream;
  const available: readonly EditableFlag[] = EDITABLE_FLAGS[type];
  if (!available.length) return { flags: [] };
  switch (extension) {
    case 'mkv':
      return {
        flags: available.filter(
          (flag) => flag !== 'clean_effects' && flag !== 'captions'
        ),
        exclusive: ['original', 'dub'],
      };
    case 'webm':
      return type === 'subtitle'
        ? {
            flags: ['default', 'forced', 'captions', 'descriptions'],
            exclusive: ['captions', 'descriptions'],
          }
        : { flags: ['default'] };
    case 'mp4':
      return {
        // FFmpeg maps each pair to one MP4 track kind and reads both names back.
        flags: available.filter(
          (flag) =>
            flag !== 'original' &&
            flag !== 'clean_effects' &&
            !(type === 'subtitle' && flag === 'hearing_impaired')
        ),
        aliases:
          type === 'subtitle'
            ? { captions: 'hearing_impaired', descriptions: 'visual_impaired' }
            : { hearing_impaired: 'captions', visual_impaired: 'descriptions' },
        autoDefault: true,
      };
    case 'mov':
    case 'm4v':
    case '3gp':
    case '3g2':
      return { flags: ['default'], autoDefault: true };
    case 'ts':
    case 'mts':
    case 'm2ts': {
      // MPEG-TS stores one audio type per ISO 639 language descriptor.
      const audioFlags = [
        'hearing_impaired',
        'visual_impaired',
        'clean_effects',
      ] as const;
      if (type === 'audio') return { flags: audioFlags, exclusive: audioFlags };
      if (type === 'subtitle' && codec === 'dvb_subtitle')
        return { flags: ['hearing_impaired'] };
      return { flags: [] };
    }
    default:
      return { flags: [] };
  }
}

/** Apply only the toggled dispositions, preserving all other source flags. */
export function applyFlagChanges(
  flags: readonly string[] = [],
  changes: FlagChanges = {}
): string[] {
  const result = new Set(flags);
  for (const [flag, enabled] of Object.entries(changes)) {
    if (enabled) result.add(flag);
    else result.delete(flag);
  }
  return [...result];
}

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

/** Orders cues by start time while preserving their original indices and ties. */
export function cueIndicesByStart(cues: readonly SubtitleCue[]): number[] {
  return cues
    .map((_, index) => index)
    .sort((a, b) => cues[a]!.start - cues[b]!.start);
}

/**
 * What the media probe learned about a file (`media.probe`, roadmap 5.6):
 * the described file and its streams, in container order. Cues are NOT
 * here — each text subtitle stream's cues are read separately and
 * asynchronously (`media.readSubtitles`).
 */
export type MediaInfo = {
  /** The file, with the container-level facts ffprobe reports (container, duration, size). */
  file: FileDescriptor;
  /** Its streams, in container order — one {@link StreamDescriptor} per stream ffprobe listed. */
  streams: readonly StreamDescriptor[];
};

/**
 * How many channels a waveform is read with: `1` folds the track into one
 * mono envelope, `2` keeps left and right (a track with more channels is
 * downmixed to stereo). The renderer picks the count from the source track.
 */
export type WaveformChannels = 1 | 2;

/**
 * A track's waveform as the timeline draws it (`media.readWaveform`): the
 * max-abs peak of every bucket of media time, per channel — enough for a
 * mirrored envelope, and two hours fit in well under 2 MB.
 */
export type Waveform = {
  /** `1`: one envelope per bucket; `2`: left then right per bucket (see {@link WaveformChannels}). */
  channels: WaveformChannels;
  /** Buckets per second of media (`100`: a bucket is 10 ms). */
  peaksPerSecond: number;
  /**
   * Max-abs peak per bucket and channel, `0`–`255`, interleaved
   * (`L, R, L, R, …` for stereo): `peaks.length === buckets × channels`.
   */
  peaks: Uint8Array;
};

/**
 * Subtitle codecs (ffprobe `codec_name`s) that carry TEXT — the ones the
 * app can read into cues and edit (see {@link subtitleCodecKind}). Taken
 * from ffmpeg's own subtitle decoders; `srt` is ffmpeg's alias of `subrip`.
 */
export const TEXT_SUBTITLE_CODECS = [
  'subrip',
  'srt',
  'ass',
  'ssa',
  'webvtt',
  'mov_text',
  'text',
  'microdvd',
  'subviewer',
  'subviewer1',
  'sami',
  'realtext',
  'jacosub',
  'mpl2',
  'vplayer',
  'pjs',
  'stl',
] as const;

/**
 * Subtitle codecs that are IMAGES (Blu-ray PGS, DVD/DVB bitmaps, XSUB):
 * nothing to read as text, nothing to edit — and, until the extract action
 * learns their file formats, nothing to extract either (see
 * {@link subtitleCodecKind}).
 */
export const BITMAP_SUBTITLE_CODECS = [
  'hdmv_pgs_subtitle',
  'dvd_subtitle',
  'dvb_subtitle',
  'xsub',
] as const;

/**
 * How the app can treat a subtitle stream, derived from its codec: `text`
 * is editable, `bitmap` is image data, `unknown` is a codec the app has no
 * rule for and treats as not editable (it can only edit what it can read as
 * text).
 */
export type SubtitleCodecKind = 'text' | 'bitmap' | 'unknown';

/**
 * Classifies a subtitle codec (see {@link SubtitleCodecKind}) — ONE rule
 * for the renderer's affordances (edit, extract) and main's subtitle reads,
 * so the two can never disagree.
 *
 * @param codec - ffprobe's `codec_name` (`subrip`, `hdmv_pgs_subtitle`, …).
 * @returns The codec's kind.
 */
export function subtitleCodecKind(codec: string): SubtitleCodecKind {
  if ((TEXT_SUBTITLE_CODECS as readonly string[]).includes(codec)) {
    return 'text';
  }
  if ((BITMAP_SUBTITLE_CODECS as readonly string[]).includes(codec)) {
    return 'bitmap';
  }
  return 'unknown';
}

/**
 * Whether a stream is a subtitle stream the app can read and edit as text
 * (see {@link subtitleCodecKind}).
 *
 * @param stream - Any stream.
 * @returns `true` for a text subtitle stream.
 */
export function isEditableSubtitle(stream: StreamDescriptor): boolean {
  return (
    stream.type === 'subtitle' && subtitleCodecKind(stream.codec) === 'text'
  );
}

/**
 * Audio codecs (ffprobe `codec_name`s) the Preview's `<video>` element
 * decodes itself — Chromium's own audio decoders as Electron ships them.
 * Chromium SKIPS a stream of any other codec: it never reaches the
 * element's `audioTracks` list and plays nothing, which is common in films
 * (`ac3`, `eac3`, `dts`, `truehd`). Such a track is played through an audio
 * proxy instead (see {@link isPreviewPlayableAudio}). Deliberately
 * conservative: a codec missing here only costs a needless conversion,
 * while one listed wrongly would play silent.
 */
export const PREVIEW_AUDIO_CODECS = [
  'aac',
  'mp3',
  'opus',
  'vorbis',
  'flac',
  'pcm_u8',
  'pcm_s16le',
  'pcm_s16be',
  'pcm_s24le',
  'pcm_s24be',
  'pcm_s32le',
  'pcm_f32le',
  'pcm_alaw',
  'pcm_mulaw',
] as const;

/**
 * Whether the Preview's `<video>` element plays an audio codec itself (see
 * {@link PREVIEW_AUDIO_CODECS}) — ONE rule for which tracks Chromium lists
 * in `audioTracks` and which need the audio proxy.
 *
 * @param codec - ffprobe's `codec_name` (`aac`, `ac3`, …).
 * @returns `true` when Chromium decodes it.
 */
export function isPreviewPlayableAudio(codec: string): boolean {
  return (PREVIEW_AUDIO_CODECS as readonly string[]).includes(codec);
}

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
 * arguments before touching a file. The optional remux stream list is
 * checked because it supplies FFmpeg's mappings.
 *
 * @param value - The candidate (an IPC argument).
 * @returns `true` when `value` can be used as a file descriptor.
 */
export function isFileDescriptor(value: unknown): value is FileDescriptor {
  return (
    isRecord(value) &&
    typeof value.path === 'string' &&
    value.path !== '' &&
    typeof value.name === 'string' &&
    (value.remuxStreams === undefined ||
      (Array.isArray(value.remuxStreams) &&
        value.remuxStreams.length === value.streamCount &&
        Array.from(value.remuxStreams).every(
          (stream: unknown) =>
            isStreamDescriptor(stream) &&
            stream.index >= 0 &&
            (stream.title === undefined || typeof stream.title === 'string')
        ) &&
        new Set(value.remuxStreams.map(({ index }) => index)).size ===
          value.remuxStreams.length))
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

export { canReorderStreamRow, moveStreamRows } from './reorder-streams';
