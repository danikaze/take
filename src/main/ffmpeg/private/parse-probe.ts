import type {
  AttachmentStreamDescriptor,
  AudioStreamDescriptor,
  FileDescriptor,
  MediaInfo,
  StreamDescriptor,
  SubtitleStreamDescriptor,
  VideoStreamDescriptor,
} from '@shared/media';
import { fileBaseName, fileExtension } from '@shared/utils/file-path';

/** A JSON object, as ffprobe prints them. */
type JsonRecord = Record<string, unknown>;

/** Whether a value is a JSON object. */
function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * A numeric field — ffprobe prints most numbers as STRINGS (`"44100"`,
 * `"6.000000"`), some as numbers (`width`). `undefined` for anything else.
 */
function numberField(record: JsonRecord, key: string): number | undefined {
  const value = record[key];
  if (typeof value === 'number')
    return Number.isFinite(value) ? value : undefined;
  if (typeof value !== 'string' || value.trim() === '') return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

/** A non-empty string field, or `undefined`. */
function stringField(record: JsonRecord, key: string): string | undefined {
  const value = record[key];
  return typeof value === 'string' && value !== '' ? value : undefined;
}

/**
 * A container tag by name, CASE-INSENSITIVELY: Matroska tags come out
 * upper-cased (`LANGUAGE`, `DURATION`), MP4 ones lower-cased.
 */
function tag(stream: JsonRecord, name: string): string | undefined {
  const tags = stream['tags'];
  if (!isRecord(tags)) return undefined;
  const key = Object.keys(tags).find(
    (candidate) => candidate.toLowerCase() === name
  );
  return key === undefined ? undefined : stringField(tags, key);
}

/**
 * ffprobe's frame-rate fraction (`24000/1001`, `25/1`) as a number;
 * `undefined` for the `0/0` it prints on non-video streams and anything
 * unparsable.
 *
 * @param value - The fraction string.
 * @returns Frames per second, or `undefined`.
 */
export function parseFrameRate(value: unknown): number | undefined {
  if (typeof value !== 'string') return undefined;
  const [numerator, denominator = '1'] = value.split('/');
  const rate = Number(numerator) / Number(denominator);
  return Number.isFinite(rate) && rate > 0 ? rate : undefined;
}

/**
 * Format names ffprobe lists for a container, keyed by the file extension
 * that names it in the app (`.mkv` → `matroska`, listed as `matroska,webm`).
 */
const CONTAINER_FORMAT_NAMES: Readonly<Record<string, string>> = {
  mkv: 'matroska',
  mka: 'matroska',
  mks: 'matroska',
  webm: 'webm',
  mp4: 'mp4',
  m4v: 'mp4',
  m4a: 'mp4',
  mov: 'mov',
  ts: 'mpegts',
  ogv: 'ogg',
  ogg: 'ogg',
};

/**
 * The container label to show: the file's extension when ffprobe's
 * `format_name` list confirms it (`matroska,webm` + `.mkv` → `mkv`,
 * `mov,mp4,m4a,3gp,3g2,mj2` + `.mp4` → `mp4`), else the first listed name.
 *
 * @param formatName - ffprobe's comma-separated `format_name`.
 * @param path - The file's path (for its extension).
 * @returns The label, or `undefined` when ffprobe listed nothing.
 */
export function containerLabel(
  formatName: string | undefined,
  path: string
): string | undefined {
  const names = formatName?.split(',').map((name) => name.trim()) ?? [];
  const extension = fileExtension(path).toLowerCase();
  if (
    extension !== '' &&
    names.includes(CONTAINER_FORMAT_NAMES[extension] ?? extension)
  ) {
    return extension;
  }
  return names[0];
}

/** ffprobe `disposition` keys that display as flag tags, with their labels. */
const FLAG_LABELS: readonly [disposition: string, label: string][] = [
  ['default', 'default'],
  ['forced', 'forced'],
  ['hearing_impaired', 'sdh'],
  ['comment', 'commentary'],
];

/** The set flags of a stream's `disposition` object, in {@link FLAG_LABELS} order. */
function streamFlags(stream: JsonRecord): string[] | undefined {
  const disposition = stream['disposition'];
  if (!isRecord(disposition)) return undefined;
  const flags = FLAG_LABELS.filter(([key]) => disposition[key] === 1).map(
    ([, label]) => label
  );
  return flags.length > 0 ? flags : undefined;
}

/** A channel layout label: ffprobe's, or one derived from the channel count. */
function channelLayout(stream: JsonRecord): string | undefined {
  const layout = stringField(stream, 'channel_layout');
  if (layout) return layout;
  const channels = numberField(stream, 'channels');
  if (channels === undefined) return undefined;
  if (channels === 1) return 'mono';
  if (channels === 2) return 'stereo';
  return `${channels} channels`;
}

/** Drops `undefined` values so descriptors carry only the facts ffprobe gave. */
function compact<T extends object>(value: T): T {
  return Object.fromEntries(
    Object.entries(value).filter(([, field]) => field !== undefined)
  ) as T;
}

/** The fields every stream kind shares, parsed once (see {@link parseStream}). */
type StreamBase = {
  index: number;
  codec: string;
  language?: string;
  title?: string;
  flags?: string[];
  probeDetails: JsonRecord;
};

/**
 * One ffprobe stream object as a {@link StreamDescriptor}, or `undefined`
 * for a stream kind the app doesn't list (`data` tracks, …) or an entry
 * without an index.
 */
function parseStream(stream: JsonRecord): StreamDescriptor | undefined {
  const index = numberField(stream, 'index');
  if (index === undefined || !Number.isInteger(index)) return undefined;
  const language = tag(stream, 'language');
  const subtitleHandler =
    stream['codec_name'] === 'mov_text'
      ? tag(stream, 'handler_name')
      : undefined;
  const base: StreamBase = compact({
    index,
    codec: stringField(stream, 'codec_name') ?? 'unknown',
    language: language === 'und' ? undefined : language,
    // FFprobe reports a MOV/MP4 track title written by FFmpeg as "name".
    title:
      tag(stream, 'title') ??
      tag(stream, 'name') ??
      (subtitleHandler === 'SubtitleHandler' ? undefined : subtitleHandler),
    flags: streamFlags(stream),
    probeDetails: stream,
  });
  switch (stream['codec_type']) {
    case 'video':
      // Matroska demuxes an IMAGE attachment (cover art) as a video stream
      // flagged `attached_pic`; the app lists it as the attachment it is.
      if (isAttachedPicture(stream)) return parseAttachment(stream, base);
      return compact<VideoStreamDescriptor>({
        ...base,
        type: 'video',
        width: numberField(stream, 'width'),
        height: numberField(stream, 'height'),
        frameRate:
          parseFrameRate(stream['r_frame_rate']) ??
          parseFrameRate(stream['avg_frame_rate']),
      });
    case 'audio':
      return compact<AudioStreamDescriptor>({
        ...base,
        type: 'audio',
        channelLayout: channelLayout(stream),
        channels: numberField(stream, 'channels'),
        sampleRate: numberField(stream, 'sample_rate'),
        bitrate: numberField(stream, 'bit_rate'),
      });
    case 'subtitle':
      return compact<SubtitleStreamDescriptor>({ ...base, type: 'subtitle' });
    case 'attachment':
      return parseAttachment(stream, base);
    default:
      return undefined;
  }
}

/** Whether a `video` stream is really cover art (`disposition.attached_pic`). */
function isAttachedPicture(stream: JsonRecord): boolean {
  const disposition = stream['disposition'];
  return isRecord(disposition) && disposition['attached_pic'] === 1;
}

/**
 * An attachment (font, cover art) — read-only, named by its container tags.
 * The codec falls back to the attached file's extension when ffprobe names
 * none (fonts: `ttf`/`otf` are reported, some builds leave it out).
 */
function parseAttachment(
  stream: JsonRecord,
  base: StreamBase
): AttachmentStreamDescriptor {
  const fileName = tag(stream, 'filename');
  const extension = fileName ? fileExtension(fileName) : '';
  // Attachments carry no flags: dispositions are meaningless for them.
  const { index, language, title, probeDetails } = base;
  return compact<AttachmentStreamDescriptor>({
    index,
    codec:
      stringField(stream, 'codec_name') ??
      (extension === '' ? 'unknown' : extension),
    type: 'attachment',
    language,
    title,
    fileName,
    mimeType: tag(stream, 'mimetype'),
    probeDetails,
    readonly: true,
  });
}

/**
 * Maps ffprobe's `-print_format json -show_format -show_streams` output onto
 * the app's data types: the file's container, duration and size from
 * `format`, one typed {@link StreamDescriptor} per listed video, audio,
 * subtitle or attachment stream (other kinds are skipped; container indexes
 * are kept, so gaps are fine). Every field is optional and missing from the
 * descriptor when ffprobe didn't report it; cue counts arrive with the cue
 * reads, not here. Pure: unit-tested against the captured fixtures in
 * `tests/fixtures/ffprobe`.
 *
 * @param output - The parsed JSON ffprobe printed.
 * @param path - The probed file's absolute path (its identity and name).
 * @returns The {@link MediaInfo}, or `undefined` when `output` isn't
 *   ffprobe output (no `streams` array).
 * @example
 * ```ts
 * const info = parseProbeOutput(JSON.parse(stdout), '/media/sample.mkv');
 * info?.streams[0]; // { index: 0, type: 'video', codec: 'h264', width: 320, … }
 * ```
 */
export function parseProbeOutput(
  output: unknown,
  path: string
): MediaInfo | undefined {
  if (!isRecord(output) || !Array.isArray(output['streams'])) return undefined;
  const format = isRecord(output['format']) ? output['format'] : {};
  const duration = numberField(format, 'duration');
  const streams = output['streams']
    .filter(isRecord)
    .map(parseStream)
    .filter((stream): stream is StreamDescriptor => stream !== undefined);
  const file: FileDescriptor = compact({
    path,
    name: fileBaseName(path),
    container: containerLabel(stringField(format, 'format_name'), path),
    duration: duration === undefined ? undefined : Math.round(duration * 1000),
    size: numberField(format, 'size'),
    bitrate: numberField(format, 'bit_rate'),
    streamCount: streams.length,
    remuxStreams: streams.map(({ index, type, codec, title }) =>
      compact({ index, type, codec, title })
    ),
  });
  return { file, streams };
}
