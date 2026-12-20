/**
 * Contract of the `media` API namespace: the renderer's window onto the main
 * process's knowledge of THE open media file — `open(path)` validates a path
 * and makes main remember it as the open file, `close()` forgets it — plus
 * the `take-media://` URL scheme through which the Preview's `<video>`
 * element streams that one file (roadmap 5.9), the queries about it
 * (`probe`, `readSubtitles`, `readWaveform` — roadmap 5.6) and the audio
 * proxies the Preview plays a track through when Chromium can't decode it
 * (`prepareAudioProxy`, served through the same scheme). Implementations
 * live in `src/main/api/media.ts`.
 */
import type {
  FileDescriptor,
  MediaInfo,
  SubtitleCue,
  Waveform,
  WaveformChannels,
} from '@shared/media';
import type { SubtitleEncoding } from '@shared/media/subtitle-encodings';
import type { Bytes, Milliseconds } from '@shared/types';

/**
 * Why a media file could not be opened (see {@link MediaOpenError}). Main
 * classifies its `fs` failures into `not-found` (nothing at the path),
 * `not-a-file` (a directory or other non-regular file) and `unreadable`
 * (permissions, or any other I/O error). `no-path` is the renderer's own —
 * never produced by main: a dropped `File` with no file on disk behind it
 * (one built in memory by script) has no path to send, so the renderer
 * classifies it here, and ONE union drives the "could not open" dialog.
 */
export type MediaOpenErrorKind =
  'no-path' | 'not-found' | 'not-a-file' | 'unreadable';

/**
 * An EXPECTED `media.open` failure. Crosses IPC as data inside
 * {@link MediaOpenResult} rather than as a thrown error: Electron serializes
 * a rejection down to its `message`, so a typed `kind` would be lost
 * (roadmap 5.6). Throwing stays for contract violations (a non-string or
 * relative path).
 */
export type MediaOpenError = {
  /** The classified cause — the UI picks its copy from it. */
  kind: MediaOpenErrorKind;
  /** The underlying message (`ENOENT: no such file or directory …`), for logs. */
  message: string;
};

/** Result of `media.open` (see {@link MediaApiNamespace}). */
export type MediaOpenResult =
  | {
      /** Discriminant. */
      ok: true;
      /** The opened file as main describes it (`name`, `size` from `fs.stat`). */
      file: FileDescriptor;
    }
  | {
      /** Discriminant. */
      ok: false;
      /** Why the path could not be opened. */
      error: MediaOpenError;
    };

/**
 * Why a media QUERY (`media.probe`, `media.readSubtitles`) could not answer
 * (see {@link MediaQueryError}): `cancelled` — the file was closed or
 * replaced before or while the query ran (the renderer ignores this one);
 * `binary-unavailable` — no `ffprobe`/`ffmpeg` resolves (Settings →
 * Advanced); `not-found` — the file vanished since it was opened;
 * `unreadable` — ffprobe/ffmpeg rejected it (corrupt, not media, a stream
 * that can't be converted to text); `timeout` — it never answered.
 */
export type MediaQueryErrorKind =
  'cancelled' | 'binary-unavailable' | 'not-found' | 'unreadable' | 'timeout';

/** An EXPECTED query failure, as data (see {@link MediaOpenError} for why). */
export type MediaQueryError = {
  /** The classified cause — the panels pick their copy from it. */
  kind: MediaQueryErrorKind;
  /** The underlying detail (the tool's stderr tail, …), for logs. */
  message: string;
};

/** Result of `media.probe` (see {@link MediaApiNamespace}). */
export type MediaProbeResult =
  | {
      /** Discriminant. */
      ok: true;
      /** The file and its streams, as ffprobe reports them. */
      info: MediaInfo;
    }
  | {
      /** Discriminant. */
      ok: false;
      /** Why the file could not be probed. */
      error: MediaQueryError;
    };

/** Result of `media.readSubtitles` (see {@link MediaApiNamespace}). */
export type MediaSubtitlesResult = {
  /** Original charset of a staged file, if known. */
  sourceEncoding?: string;
  /** Detection failed or decoding encountered replacement characters. */
  decodingWarning?: boolean;
} & (
  | {
      /** Discriminant. */
      ok: true;
      /** The stream's cues, in file order, text RAW (inline tags kept). */
      cues: readonly SubtitleCue[];
    }
  | {
      /** Discriminant. */
      ok: false;
      /** Why the stream could not be read. */
      error: MediaQueryError;
    }
);

/** Result of reading embedded text subtitle tracks together. */
export type MediaSubtitleTracksResult =
  | {
      /** Discriminant. */
      ok: true;
      /** Cues by container stream index. */
      cuesByStream: ReadonlyMap<number, readonly SubtitleCue[]>;
    }
  | {
      /** Discriminant. */
      ok: false;
      /** Why the batch could not be read. */
      error: MediaQueryError;
    };

/** Result of `media.readWaveform` (see {@link MediaApiNamespace}). */
export type MediaWaveformResult =
  | {
      /** Discriminant. */
      ok: true;
      /** The track's peaks (see {@link Waveform}). */
      waveform: Waveform;
    }
  | {
      /** Discriminant. */
      ok: false;
      /** Why the track could not be read. */
      error: MediaQueryError;
    };

/** Result of `media.prepareAudioProxy` (see {@link MediaApiNamespace}). */
export type MediaAudioProxyResult =
  | {
      /** Discriminant. */
      ok: true;
      /**
       * The proxy's `take-media://` URL (see {@link audioProxyUrl}) — the
       * Preview's `<audio>` element plays it. Resolves while the file stays
       * open; closing or replacing it deletes the proxy.
       */
      url: string;
      /** Optional waveform decoded alongside a new proxy. */
      waveform?: Waveform;
    }
  | {
      /** Discriminant. */
      ok: false;
      /**
       * Why there is no proxy. `cancelled` also covers the conversion being
       * turned off (the `convertPreviewAudio` setting) before or while it ran.
       */
      error: MediaQueryError;
    };

/**
 * How far an audio proxy's conversion got (`media.audioProxyProgress`):
 * the media time ffmpeg has converted up to. The renderer turns it into a
 * percentage with the duration it already knows from the probe.
 */
export type AudioProxyProgress = {
  /** The open file the proxy is for. */
  path: string;
  /** The audio stream being converted (its container index). */
  streamIndex: number;
  /** Media time converted so far. */
  outTime: Milliseconds;
};

/** Identifies the waveform to collect during a new proxy conversion. */
export type ProxyWaveformRequest = {
  /** Request ID used to correlate incremental peaks. */
  requestId: number;
  /** Waveform channel mode. */
  channels: WaveformChannels;
};

/** A contiguous batch of decoded waveform buckets. */
export type WaveformBatch = {
  /** Identifies one waveform read. */
  requestId: number;
  /** Time buckets per second of audio. */
  peaksPerSecond: number;
  /** Zero-based position of the first bucket in the track. */
  firstBucket: number;
  /** Peak bytes interleaved by channel within each bucket. */
  peaks: Uint8Array;
};

/** A remembered media file and the result of checking its path on disk. */
export type RecentMediaFile = {
  /** Absolute path used to open the file. */
  path: string;
  /** Whether the path still points to a regular file. */
  exists: boolean;
};

/** Methods of the `media` namespace: the open file, as main knows it. */
export type MediaApiNamespace = {
  /** Bytes occupied by records governed by the media cache limits. */
  getCacheUsage(): Promise<number>;
  /** Clears managed media records and returns the bytes still in use. */
  clearCache(): Promise<number>;
  /** Lists remembered media paths, newest first, after checking them on disk. */
  listRecent(): Promise<RecentMediaFile[]>;
  /** Restores the file left open if enabled and available at startup. */
  restoreOnStartup(): Promise<FileDescriptor | undefined>;
  /**
   * Opens a media file by its absolute path: main checks it is an existing,
   * readable regular file, describes it (`fs.stat`), and from then on serves
   * it — and ONLY it — through the `take-media://` scheme (see
   * {@link mediaUrl}); the previously open file, if any, stops resolving.
   * Expected failures come back as `{ ok: false }`; a non-string or
   * non-absolute path is a contract violation and throws.
   */
  open(path: string): Promise<MediaOpenResult>;
  /**
   * Forgets the open file: its `take-media://` URL stops resolving, and
   * every outstanding query about it (a running probe) is aborted.
   */
  close(): Promise<void>;
  /** Opens the current media file's containing folder in the OS file manager. */
  showFolder(): Promise<void>;
  /**
   * Describes the OPEN file with ffprobe — container, duration, and every
   * stream with its typed details (roadmap 5.6). A query, not a job: the
   * renderer awaits it right after `open` and fills the Streams panel in.
   * Its lifetime is the file's: `open` of another path or `close` aborts a
   * running probe, which then answers `cancelled` — as does a probe for a
   * path that is no longer the open file. Expected failures are data
   * ({@link MediaProbeResult}); a non-absolute path throws.
   */
  probe(path: string): Promise<MediaProbeResult>;
  /**
   * Reads one TEXT subtitle stream of the OPEN file as cues (roadmap 5.6):
   * `ffmpeg -map 0:N -f srt` converts it to SRT, whose inline tags stay in
   * the cue text (displayed formatted, edited raw). A query with the same
   * lifetime rules as `probe`: aborted by `open`/`close`, `cancelled` for
   * a path that is no longer the open file. The renderer asks only for
   * streams `subtitleCodecKind` calls text; a bitmap stream answers
   * `unreadable`. A non-absolute path or a non-integer index throws.
   */
  readSubtitles(
    path: string,
    streamIndex: number,
    encoding?: SubtitleEncoding
  ): Promise<MediaSubtitlesResult>;
  /** Reads the requested embedded text subtitle tracks in a single pass. */
  readSubtitleTracks(
    path: string,
    streamIndexes: readonly number[]
  ): Promise<MediaSubtitleTracksResult>;
  /** Reads cues from the external subtitle file of an active add-stream job. */
  readStagedSubtitles(jobId: string): Promise<MediaSubtitlesResult>;
  /**
   * Reads one audio stream of the OPEN file as waveform peaks: ffmpeg
   * decodes it to low-rate PCM (`-ac <channels> -ar 8000 -f s16le`), main
   * folds samples into max-abs peaks per 10 ms. Pass a request ID to
   * receive progressive batches while decoding. The final result carries
   * the complete waveform, including cache hits. The renderer requests one
   * channel for mono sources and two otherwise. Same lifetime rules as the
   * other queries; a
   * non-absolute path, a non-integer index or a channel count other than
   * 1 or 2 throws. With `cacheOnly`, a miss returns `cancelled` without
   * starting FFmpeg.
   */
  readWaveform(
    path: string,
    streamIndex: number,
    channels: WaveformChannels,
    cacheOnly?: boolean,
    requestId?: number
  ): Promise<MediaWaveformResult>;

  /** Reads one stream's size. Pass false to reuse existing work only. */
  readStreamSize(
    path: string,
    streamIndex: number,
    startScan?: boolean
  ): Promise<Bytes | undefined>;
  /** Reads the waveform of an active add-stream job, with the same cache-only behavior. */
  readStagedWaveform(
    jobId: string,
    channels: WaveformChannels,
    cacheOnly?: boolean,
    requestId?: number
  ): Promise<MediaWaveformResult>;
  /**
   * Converts one audio stream of the OPEN file into an AUDIO PROXY the
   * Preview can play — for a codec Chromium can't decode
   * (`isPreviewPlayableAudio`): ffmpeg writes it, downmixed to stereo, to a
   * temporary file (Opus, or AAC where the ffmpeg build lacks libopus),
   * which main then serves through `take-media://`. Reads the WHOLE file,
   * so it takes a while; `media.audioProxyProgress` reports how far it got.
   * A proxy is cached per stream while the file stays open (asking again
   * answers at once, and a request for a conversion in flight joins it);
   * closing or replacing the file aborts the conversions and deletes the
   * proxies. Answers `cancelled` while the `convertPreviewAudio` setting is
   * off — and when it is turned off mid-conversion. Same lifetime rules as
   * the other queries; a non-absolute path or a non-integer index throws.
   * With `cacheOnly`, a miss returns `cancelled` without starting FFmpeg.
   */
  prepareAudioProxy(
    path: string,
    streamIndex: number,
    cacheOnly?: boolean,
    waveform?: ProxyWaveformRequest
  ): Promise<MediaAudioProxyResult>;
  /** Prepares a proxy for an active add-stream job, with the same cache-only behavior. */
  prepareStagedAudioProxy(
    jobId: string,
    cacheOnly?: boolean,
    waveform?: ProxyWaveformRequest
  ): Promise<MediaAudioProxyResult>;
};

/**
 * The `media` slice of the bridged-method allowlist, aggregated into
 * `API_METHOD_NAMES` in `./index`. The `satisfies` clause catches a
 * misspelled or non-existent method name.
 */
export const MEDIA_METHOD_NAMES = [
  'getCacheUsage',
  'clearCache',
  'listRecent',
  'restoreOnStartup',
  'open',
  'close',
  'showFolder',
  'probe',
  'readSubtitles',
  'readSubtitleTracks',
  'readStagedSubtitles',
  'readStreamSize',
  'readWaveform',
  'readStagedWaveform',
  'prepareAudioProxy',
  'prepareStagedAudioProxy',
] as const satisfies readonly (keyof MediaApiNamespace & string)[];

/** Push events of the `media` namespace, keyed by name, with their payloads. */
export type MediaApiEvents = {
  /**
   * An audio proxy's conversion advanced (see `prepareAudioProxy`) — about
   * twice a second while ffmpeg runs.
   */
  'media.audioProxyProgress': AudioProxyProgress;
  'media.waveformBatch': WaveformBatch;
  /** Current byte totals while the open file's size scan is in progress. */
  'media.streamSizeProgress': {
    path: string;
    sizes: Readonly<Partial<Record<number, Bytes>>>;
  };
};

/**
 * The `media` slice of the bridged-event allowlist, aggregated into
 * `API_EVENT_NAMES` in `./index`.
 */
export const MEDIA_EVENT_NAMES = [
  'media.audioProxyProgress',
  'media.waveformBatch',
  'media.streamSizeProgress',
] as const satisfies readonly (keyof MediaApiEvents)[];

/**
 * The custom URL scheme the Preview's `<video>` element loads the open file
 * through: main registers it as a privileged, streamable scheme and serves
 * only the file `media.open` accepted (`src/main/api/media.ts`) — and that
 * file's audio proxies, under their own host (see {@link audioProxyUrl}).
 * Why not `file:`: the dev renderer runs on an `http://localhost` origin,
 * from which Chromium refuses local files — and `file:` in `media-src`
 * would let the page play anything on disk. The renderer's CSP lists this
 * scheme in `media-src` (`src/renderer/index.html`).
 */
export const MEDIA_URL_SCHEME = 'take-media';

/** Fixed host of every media URL — the OS path travels in the path segment. */
const MEDIA_URL_HOST = 'file';

/** Fixed host of every audio proxy URL — the proxy's id travels in the path. */
const AUDIO_PROXY_URL_HOST = 'proxy';

/**
 * The decoded single path segment of a `take-media://<host>/…` URL —
 * `undefined` for another scheme or host, an unparsable URL or a malformed
 * escape. Tolerates Chromium's canonicalization of the request URL (it may
 * re-case the escapes).
 */
function mediaUrlSegment(url: string, host: string): string | undefined {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== `${MEDIA_URL_SCHEME}:` || parsed.host !== host) {
      return undefined;
    }
    return decodeURIComponent(parsed.pathname.slice(1));
  } catch {
    return undefined;
  }
}

/**
 * The `take-media://` URL of a file
 * (`/media/sample.mkv` → `take-media://file/%2Fmedia%2Fsample.mkv`). The
 * whole OS path is ONE percent-encoded segment — separators included, so
 * `..` can never form a segment of its own and the URL parser never
 * normalizes the path away — and {@link mediaUrlPath} inverts it exactly.
 *
 * @param path - The file's absolute OS path (either separator style).
 * @returns The URL to set as the `<video>` element's `src`.
 */
export function mediaUrl(path: string): string {
  return `${MEDIA_URL_SCHEME}://${MEDIA_URL_HOST}/${encodeURIComponent(path)}`;
}

/**
 * The OS path a {@link mediaUrl} URL names — `undefined` for anything that
 * isn't one (another scheme or host, an unparsable URL, a malformed escape),
 * so the protocol handler can refuse it. Tolerates Chromium's
 * canonicalization of the request URL (it may re-case the escapes).
 *
 * @param url - The URL a request arrived with.
 * @returns The decoded path, or `undefined`.
 */
export function mediaUrlPath(url: string): string | undefined {
  return mediaUrlSegment(url, MEDIA_URL_HOST);
}

/**
 * The `take-media://` URL of an audio proxy (`take-media://proxy/<id>`):
 * main hands it out with the proxy (`media.prepareAudioProxy`) and serves
 * it while the open file stays open. The id is main's random one, never a
 * path, so a URL can't be forged for anything else on disk, and a stale one
 * (a since-closed file's) simply 404s.
 *
 * @param id - The proxy's id.
 * @returns The URL to set as the `<audio>` element's `src`.
 */
export function audioProxyUrl(id: string): string {
  return `${MEDIA_URL_SCHEME}://${AUDIO_PROXY_URL_HOST}/${encodeURIComponent(id)}`;
}

/**
 * The proxy id an {@link audioProxyUrl} URL names — `undefined` for
 * anything that isn't one, so the protocol handler can refuse it.
 *
 * @param url - The URL a request arrived with.
 * @returns The decoded id, or `undefined`.
 */
export function audioProxyUrlId(url: string): string | undefined {
  return mediaUrlSegment(url, AUDIO_PROXY_URL_HOST);
}
