import { once } from 'node:events';
import { createReadStream } from 'node:fs';
import type { ReadStream } from 'node:fs';
import {
  access,
  constants,
  mkdir,
  mkdtemp,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import { dirname, extname, isAbsolute, join } from 'node:path';
import { Readable } from 'node:stream';

import { app, BrowserWindow, protocol, shell } from 'electron';

import { createAudioProxies } from '@main/audio-proxies';
import type { AudioProxies } from '@main/audio-proxies';
import {
  isFfmpegError,
  parseProbeOutput,
  parseSrt,
  probeMedia,
  readStreamSizes,
  readSubtitleData,
  readSubtitleStream,
  readSubtitleTracks,
  readWaveform,
  WAVEFORM_PEAKS_PER_SECOND,
} from '@main/ffmpeg';
import type { QueryError } from '@main/ffmpeg';
import { convertSubtitleToUtf8 } from '@main/jobs';
import { log } from '@main/logs';
import {
  cacheAgeToMilliseconds,
  createMediaCache,
  mediaFileKey,
} from '@main/media-cache';
import { createStreamSizeReader } from '@main/media-stream-sizes';
import {
  onSettingChange,
  readSetting,
  resolveCacheFolder,
  writeSetting,
} from '@main/settings';
import type { BinaryName } from '@shared/api';
import {
  audioProxyUrl,
  audioProxyUrlId,
  MEDIA_URL_SCHEME,
  isFfmpegReady,
  mediaUrlPath,
} from '@shared/api';
import type {
  AppApi,
  MediaAudioProxyResult,
  MediaOpenErrorKind,
  MediaOpenResult,
  MediaProbeResult,
  MediaQueryError,
  MediaSubtitlesResult,
  MediaWaveformResult,
  ProxyWaveformRequest,
} from '@shared/api';
import { TEMP_FOLDER_NAME } from '@shared/constants';
import type { FileDescriptor, WaveformChannels } from '@shared/media';
import {
  isSubtitleEncoding,
  type SubtitleEncoding,
} from '@shared/media/subtitle-encodings';
import type { Milliseconds } from '@shared/types';
import { parseByteRange } from '@shared/utils/byte-range';
import { fileBaseName } from '@shared/utils/file-path';
import { addedStreamType } from '@shared/utils/stream-file';
import { videoMimeType } from '@shared/utils/video-file';

import { emitApiEvent } from './events';
import { getBinaryResolver } from './ffmpeg';
import {
  findStagedAddStream,
  setJobWorkspace,
  stagedSubtitlePreview,
} from './jobs';

/**
 * Path of THE open media file — what `media.open` accepted last, forgotten
 * by `media.close`. The `take-media://` handler serves this path and nothing
 * else: the renderer never sees Node, and this keeps it from streaming an
 * arbitrary file by building a URL for it. `undefined` until a file opens.
 */
let openPath: string | undefined;
/** A close invalidates file checks that are still in flight. */
let closeGeneration = 0;

/**
 * Aborts every outstanding query about the open file — the running probe,
 * later the cue reads (roadmap 5.6: one controller per loaded file). Replaced
 * by `open`, dropped by `close`: a query's lifetime is its file's, so the
 * renderer never needs a "cancel" call of its own.
 */
let openQueries: AbortController | undefined;
let streamSizeQueries: AbortController | undefined;

const mediaCache = createMediaCache(
  () => ({
    folder: join(resolveCacheFolder(), 'take-media'),
    maxBytes: readSetting('cacheMaxSizeMb') * 1_000_000,
    maxAgeMs: cacheAgeToMilliseconds(readSetting('cacheMaxAgeDays')),
    maxFiles: readSetting('cacheMaxFiles'),
  }),
  'stream-sizes-v1.json'
);

const readOpenStreamSizes = createStreamSizeReader(
  async (path, signal, onProgress) => {
    const ffprobe = await resolvedBinary('ffprobe');
    if (!ffprobe || signal.aborted) return undefined;
    try {
      return await readStreamSizes(ffprobe, path, signal, onProgress);
    } catch (error) {
      if (!isFfmpegError(error)) throw error;
      if (error.kind !== 'cancelled') {
        log.warn(`Could not read stream sizes of ${path}: ${error.message}`);
      }
      return undefined;
    }
  },
  (path, sizes) => emitApiEvent('media.streamSizeProgress', { path, sizes }),
  mediaCache
);

function startAutomaticStreamSizes(): void {
  if (
    !openPath ||
    !streamSizeQueries ||
    readSetting('streamSizeMode') !== 'always'
  )
    return;
  void readOpenStreamSizes(openPath, streamSizeQueries.signal).catch(
    (error: unknown) => log.warn('Could not measure stream sizes:', error)
  );
}

/** Applies stream-size policy changes to the open file. */
export function registerStreamSizes(): void {
  void mediaCache.prune();
  for (const key of [
    'cacheFolder',
    'cacheMaxSizeMb',
    'cacheMaxAgeDays',
    'cacheMaxFiles',
  ] as const) {
    onSettingChange(key, () => {
      void mediaCache.prune();
    });
  }
  onSettingChange('streamSizeMode', (mode) => {
    if (mode === 'never' && streamSizeQueries) {
      streamSizeQueries.abort();
      streamSizeQueries = new AbortController();
    }
    if (mode === 'always') startAutomaticStreamSizes();
  });
}

/**
 * How old another launch's leftover proxy folder must be before the startup
 * sweep deletes it — old enough that it can't be a second instance still
 * running (an e2e run next to `npm run dev`).
 */
const STALE_AUDIO_PROXY_AGE: Milliseconds = 24 * 60 * 60_000;

/** The store behind {@link getAudioProxies}, created on first use. */
let audioProxies: AudioProxies | undefined;

/**
 * The open file's audio proxies (`src/main/audio-proxies`), written under
 * the app's folder in the OS temp folder (`<temp>/take-media-tool/audio-proxies`
 * — `TEMP_FOLDER_NAME`). Completed conversions can also be reused from the
 * persistent media cache. Created on first use, once the app
 * is ready.
 */
function getAudioProxies(): AudioProxies {
  audioProxies ??= createAudioProxies({
    root: join(app.getPath('temp'), TEMP_FOLDER_NAME, 'audio-proxies'),
    cache: mediaCache,
    onProgress: (progress) => {
      emitApiEvent('media.audioProxyProgress', progress);
    },
  });
  return audioProxies;
}

/**
 * The streams serving audio proxies right now. Chromium keeps a media
 * request open to buffer ahead, so a proxy is usually still OPEN when it is
 * deleted — and on Windows an open file (and so its folder) only goes once
 * its last handle closes. {@link closeProxyStreams} closes them first.
 */
const proxyStreams = new Set<ReadStream>();

/**
 * Closes every stream serving an audio proxy (see {@link proxyStreams}) —
 * the page loses those responses, which only happens once their proxies
 * are going anyway.
 *
 * @returns Resolves once every stream released its file.
 */
async function closeProxyStreams(): Promise<void> {
  await Promise.all(
    [...proxyStreams].map(async (stream) => {
      if (stream.closed) return;
      const closed = once(stream, 'close');
      stream.destroy();
      await closed;
    })
  );
}

/**
 * Forgets the open file: its URL stops resolving, its queries abort, and
 * its audio proxies are cancelled, no longer served, and deleted.
 */
function forgetOpenFile(): void {
  openQueries?.abort();
  streamSizeQueries?.abort();
  openQueries = undefined;
  streamSizeQueries = undefined;
  openPath = undefined;
  // Both at once: `clear` forgets the proxies synchronously (a reopen must
  // not find them), and deleting a file still open works — it goes when
  // its stream closes.
  void closeProxyStreams();
  void getAudioProxies().clear();
}

/**
 * Logs a query that failed for a reason worth knowing — never a
 * cancellation, which is just the file closing under it.
 *
 * @param query - What was asked (`Probing`, `Reading the subtitles of`, …).
 * @param path - The file asked about.
 * @param error - The failure.
 */
function logQueryFailure(
  query: string,
  path: string,
  error: MediaQueryError
): void {
  if (error.kind === 'cancelled') return;
  log.warn(`${query} ${path} failed (${error.kind}): ${error.message}`);
}

/** IPC arguments are untrusted: a media path is an ABSOLUTE string. */
function assertMediaPath(path: unknown): asserts path is string {
  if (typeof path !== 'string' || !isAbsolute(path)) {
    throw new Error(`Invalid media path: ${JSON.stringify(path)}`);
  }
}

/** Classifies a `node:fs` failure by its `code` (see `MediaOpenErrorKind`). */
function fsErrorKind(error: unknown): MediaOpenErrorKind {
  const code = (error as NodeJS.ErrnoException | undefined)?.code;
  return code === 'ENOENT' || code === 'ENOTDIR' ? 'not-found' : 'unreadable';
}

/** The message of any thrown value, for the result's `message`. */
function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Checks that `path` is an existing, readable regular file and describes it
 * (`name`, `size`) — the `fs.stat`-only media query of roadmap 5.9; the
 * probe fills in the rest when the ffmpeg library lands (5.6).
 *
 * @param path - An absolute path.
 * @returns The described file, or the classified expected failure.
 */
async function describeMediaFile(path: string): Promise<MediaOpenResult> {
  try {
    const stats = await stat(path);
    if (!stats.isFile()) {
      return {
        ok: false,
        error: { kind: 'not-a-file', message: `${path} is not a regular file` },
      };
    }
    await access(path, constants.R_OK);
    return {
      ok: true,
      file: { path, name: fileBaseName(path), size: stats.size },
    };
  } catch (error) {
    return {
      ok: false,
      error: { kind: fsErrorKind(error), message: errorMessage(error) },
    };
  }
}

/** Persists the current file independently of recent-file history. */
function rememberOpenPath(path: string): void {
  try {
    if (readSetting('resumeFilePath') !== path) {
      writeSetting('resumeFilePath', path);
    }
  } catch (error) {
    log.warn('Could not save the file to resume:', error);
  }
}

/** Makes a validated file available to the renderer and remembers it. */
function acceptOpenFile(file: FileDescriptor): void {
  forgetOpenFile();
  openPath = file.path;
  openQueries = new AbortController();
  setJobWorkspace(file.path, openQueries.signal);
  streamSizeQueries = new AbortController();
  startAutomaticStreamSizes();
  rememberOpenPath(file.path);
  log.info(`Opened ${file.path}`);
  try {
    const limit = readSetting('recentFileLimit');
    if (limit > 0) {
      const history = readSetting('recentFilePaths');
      const paths = [
        file.path,
        ...history.filter((item) => item !== file.path),
      ];
      writeSetting('recentFilePaths', paths.slice(0, limit));
    }
  } catch (error) {
    log.warn('Could not save recent files:', error);
  }
}

/**
 * Implementations of the `media` API namespace (contract in
 * `src/shared/api/media.ts`): main's knowledge of the open file. Thin by
 * design — validate the untrusted path, describe it, remember it for the
 * protocol handler below. Typing the object as `AppApi['media']` keeps it in
 * sync with the contract.
 */
export const mediaHandlers: AppApi['media'] = {
  async getCacheUsage() {
    const bytes = await mediaCache.usage();
    if (bytes === undefined)
      throw new Error('Could not read media cache usage.');
    return bytes;
  },

  async clearCache() {
    const bytes = await mediaCache.clear();
    if (bytes === undefined)
      throw new Error('Could not clear the media cache.');
    return bytes;
  },

  async listRecent() {
    const paths = readSetting('recentFilePaths')
      .filter(isAbsolute)
      .slice(0, readSetting('recentFileLimit'));
    return Promise.all(
      paths.map(async (path) => {
        try {
          return { path, exists: (await stat(path)).isFile() };
        } catch {
          return { path, exists: false };
        }
      })
    );
  },

  async restoreOnStartup() {
    const path = readSetting('resumeFilePath');
    if (readSetting('startupMode') === 'welcome' || !isAbsolute(path)) {
      if (openPath !== undefined) forgetOpenFile();
      rememberOpenPath('');
      return undefined;
    }

    const ffmpeg = await getBinaryResolver().resolution();
    if (ffmpeg.systemChangedOnStartup || !isFfmpegReady(ffmpeg.active)) {
      return undefined;
    }

    const result = await describeMediaFile(path);
    if (result.ok) {
      acceptOpenFile(result.file);
      return result.file;
    }

    if (openPath !== undefined) forgetOpenFile();
    rememberOpenPath('');
    if (result.error.kind === 'not-found') {
      log.info(`Could not resume ${path}: the file no longer exists`);
    } else {
      log.warn(`Could not resume ${path}: ${result.error.message}`);
    }
    return undefined;
  },

  async open(path) {
    assertMediaPath(path);
    const closesBefore = closeGeneration;
    const result = await describeMediaFile(path);
    if (closesBefore !== closeGeneration) return result;
    // Only a successful open replaces the open file: a failed one leaves the
    // renderer on the previous file, which must stay served and probed.
    if (result.ok) {
      acceptOpenFile(result.file);
    } else {
      log.warn(
        `Could not open ${path} (${result.error.kind}): ${result.error.message}`
      );
    }
    return result;
  },

  async close() {
    closeGeneration += 1;
    if (openPath !== undefined) {
      log.info(`Closed ${openPath}`);
    }
    forgetOpenFile();
    rememberOpenPath('');
  },

  async showFolder() {
    if (openPath === undefined) return;
    const directory = dirname(openPath);
    const error = await shell.openPath(directory);
    if (error)
      log.warn(`Could not open the media folder ${directory}: ${error}`);
  },

  async probe(path) {
    assertMediaPath(path);
    const query = openQuery(path);
    if (!query) return cancelledQuery(path);
    const version = await mediaFileKey(path);
    if (query.signal.aborted) return cancelledQuery(path);
    if (version) {
      const cached = parseProbeOutput(
        await mediaCache.readMediaInfo(version),
        path
      );
      if (cached && (await mediaFileKey(path)) === version) {
        if (query.signal.aborted) return cancelledQuery(path);
        return { ok: true, info: cached };
      }
    }
    if (query.signal.aborted) return cancelledQuery(path);
    const ffprobe = await resolvedBinary('ffprobe');
    if (ffprobe === undefined) return binaryUnavailable('ffprobe');
    const startedAt = Date.now();
    try {
      const result = await probeMedia({ ffprobe }, path, query);
      if (result.ok) {
        if (
          version &&
          !query.signal.aborted &&
          (await mediaFileKey(path)) === version
        ) {
          await mediaCache.writeMediaInfo(version, result.json);
        }
        if (query.signal.aborted) return cancelledQuery(path);
        log.debug(
          `Probed ${path} in ${Date.now() - startedAt} ms: ${result.value.streams.length} stream(s)`
        );
        return { ok: true, info: result.value };
      }
      const error = await classifyQueryFailure(path, result.error);
      logQueryFailure('Probing', path, error);
      return { ok: false, error };
    } catch (error) {
      if (isFfmpegError(error) && error.kind === 'cancelled') {
        return cancelledQuery(path);
      }
      throw error;
    }
  },

  async readStreamSize(path, streamIndex, startScan = true) {
    assertMediaPath(path);
    assertStreamIndex(streamIndex);
    if (
      path !== openPath ||
      !streamSizeQueries ||
      readSetting('streamSizeMode') === 'never'
    ) {
      return undefined;
    }
    return (
      await readOpenStreamSizes(
        path,
        streamSizeQueries.signal,
        startScan === true
      )
    )?.[streamIndex];
  },

  async readSubtitles(path, streamIndex, encoding) {
    if (encoding !== undefined && !isSubtitleEncoding(encoding))
      throw new TypeError('Invalid subtitle encoding');
    assertMediaPath(path);
    assertStreamIndex(streamIndex);
    const query = openQuery(path);
    if (!query) return cancelledQuery(path);
    return querySubtitles(path, streamIndex, query.signal, encoding);
  },

  async readSubtitleTracks(path, streamIndexes) {
    assertMediaPath(path);
    if (!Array.isArray(streamIndexes)) {
      throw new TypeError('Expected subtitle stream indexes');
    }
    for (const index of streamIndexes) assertStreamIndex(index);
    const indexes = [...new Set(streamIndexes)];
    const query = openQuery(path);
    if (!query) return cancelledQuery(path);
    if (indexes.length === 0) return { ok: true, cuesByStream: new Map() };
    const ffmpeg = await resolvedBinary('ffmpeg');
    if (ffmpeg === undefined) return binaryUnavailable('ffmpeg');
    const startedAt = Date.now();
    try {
      const result = await readSubtitleTracks({ ffmpeg }, path, indexes, query);
      if (query.signal.aborted) return cancelledQuery(path);
      if (!result.ok) {
        const error = await classifyQueryFailure(path, result.error);
        if (query.signal.aborted) return cancelledQuery(path);
        logQueryFailure('Reading the subtitles of', path, error);
        return { ok: false, error };
      }
      const cuesByStream = new Map(
        indexes.map((index, position) => [index, result.value[position]!])
      );
      log.debug(
        `Read subtitle tracks #${indexes.join(', #')} of ${path} in ${Date.now() - startedAt} ms`
      );
      return { ok: true, cuesByStream };
    } catch (error) {
      if (
        query.signal.aborted ||
        (isFfmpegError(error) && error.kind === 'cancelled')
      ) {
        return cancelledQuery(path);
      }
      throw error;
    }
  },

  async readStagedSubtitles(jobId) {
    const input = findStagedAddStream(jobId);
    if (!input || addedStreamType(input.file.path) !== 'subtitle') {
      return {
        ok: false,
        error: { kind: 'unreadable', message: 'No staged subtitle file' },
      };
    }
    const query = openQuery(input.source.path);
    if (!query && (app.isPackaged || openPath !== undefined)) {
      return cancelledQuery(input.source.path);
    }
    const cues = input.editedCues ?? input.cues;
    if (cues) return { ok: true, cues };
    const { bytes, ...encoding } = stagedSubtitlePreview(jobId);
    const extension = extname(input.file.path);
    if (!bytes.length && extension.toLowerCase() === '.srt')
      return { ok: true, cues: [], ...encoding };
    const root = join(
      app.getPath('temp'),
      TEMP_FOLDER_NAME,
      'generated-subtitles'
    );
    await mkdir(root, { recursive: true });
    const directory = await mkdtemp(join(root, 'preview-'));
    try {
      const path = join(directory, 'track' + extension);
      await writeFile(path, bytes, { signal: query?.signal });
      let result = await querySubtitles(path, 0, query?.signal);
      if (
        extension.toLowerCase() === '.srt' &&
        (result.ok || result.error.kind === 'unreadable')
      ) {
        const cues = parseSrt(bytes.toString('utf8'));
        if (cues.length > (result.ok ? result.cues.length : 0))
          result = { ok: true, cues };
      }
      return { ...result, ...encoding };
    } catch (error) {
      if (query?.signal.aborted) return cancelledQuery(input.source.path);
      throw error;
    } finally {
      await rm(directory, { recursive: true, force: true }).catch((error) =>
        log.warn('Could not remove temporary subtitle preview', error)
      );
    }
  },

  async readWaveform(path, streamIndex, channels, cacheOnly, requestId) {
    assertMediaPath(path);
    assertStreamIndex(streamIndex);
    assertWaveformChannels(channels);
    const query = openQuery(path);
    if (!query) return cancelledQuery(path);
    return queryWaveform(
      path,
      streamIndex,
      channels,
      query.signal,
      cacheOnly === true,
      requestId
    );
  },

  async readStagedWaveform(jobId, channels, cacheOnly, requestId) {
    assertWaveformChannels(channels);
    const input = stagedAudioInput(jobId);
    if (!input) return missingStagedAudio();
    return queryWaveform(
      input.path,
      0,
      channels,
      input.signal,
      cacheOnly === true,
      requestId
    );
  },

  async prepareAudioProxy(path, streamIndex, cacheOnly, waveform) {
    assertMediaPath(path);
    assertStreamIndex(streamIndex);
    const query = openQuery(path);
    if (!query) return cancelledQuery(path);
    return prepareProxy(
      path,
      streamIndex,
      query.signal,
      cacheOnly === true,
      waveform
    );
  },

  async prepareStagedAudioProxy(jobId, cacheOnly, waveform) {
    const input = stagedAudioInput(jobId);
    if (!input) return missingStagedAudio();
    return prepareProxy(
      input.path,
      0,
      input.signal,
      cacheOnly === true,
      waveform
    );
  },
};

/** The external audio path and the lifetime of the workspace that staged it. */
function stagedAudioInput(
  jobId: string
): { path: string; signal?: AbortSignal } | undefined {
  const input = findStagedAddStream(jobId);
  if (!input || addedStreamType(input.file.path) !== 'audio') return undefined;
  const query = openQuery(input.source.path);
  if (!query && (app.isPackaged || openPath !== undefined)) return undefined;
  return { path: input.file.path, signal: query?.signal };
}

/** An external audio job no longer exists or belongs to a different workspace. */
function missingStagedAudio(): { ok: false; error: MediaQueryError } {
  return {
    ok: false,
    error: { kind: 'unreadable', message: 'No staged audio file' },
  };
}

/** Decodes the waveform for an embedded track or a staged audio file. */
async function queryWaveform(
  path: string,
  streamIndex: number,
  channels: WaveformChannels,
  signal: AbortSignal | undefined,
  cacheOnly: boolean,
  requestId?: number
): Promise<MediaWaveformResult> {
  if (requestId !== undefined && !Number.isSafeInteger(requestId)) {
    throw new TypeError('Expected an integer waveform request ID');
  }
  const version = await mediaFileKey(path);
  if (signal?.aborted) return cancelledQuery(path);
  if (version) {
    const peaks = await mediaCache.readWaveform(version, streamIndex, channels);
    if (peaks && (await mediaFileKey(path)) === version) {
      if (signal?.aborted) return cancelledQuery(path);
      return {
        ok: true,
        waveform: {
          channels,
          peaksPerSecond: WAVEFORM_PEAKS_PER_SECOND,
          peaks,
        },
      };
    }
  }
  if (cacheOnly || signal?.aborted) return cancelledQuery(path);
  const ffmpeg = await resolvedBinary('ffmpeg');
  if (ffmpeg === undefined) return binaryUnavailable('ffmpeg');
  try {
    const result = await readWaveform({ ffmpeg }, path, streamIndex, {
      channels,
      signal,
      onPeaks: waveformBatchPublisher(requestId, signal),
    });
    if (result.ok) {
      if (
        version &&
        !signal?.aborted &&
        (await mediaFileKey(path)) === version
      ) {
        await mediaCache.writeWaveform(
          version,
          streamIndex,
          channels,
          result.value.peaks
        );
      }
      if (signal?.aborted) return cancelledQuery(path);
      return { ok: true, waveform: result.value };
    }
    const error = await classifyQueryFailure(path, result.error);
    logQueryFailure('Reading the waveform of', path, error);
    return { ok: false, error };
  } catch (error) {
    if (isFfmpegError(error) && error.kind === 'cancelled') {
      return cancelledQuery(path);
    }
    throw error;
  }
}

/** Coalesces decoded buckets into request-scoped updates at most every 100 ms. */
function waveformBatchPublisher(
  requestId: number | undefined,
  signal: AbortSignal | undefined
): ((peaks: Uint8Array, firstBucket: number) => void) | undefined {
  if (requestId === undefined) return undefined;
  const pending: Uint8Array[] = [];
  let firstPendingBucket = 0;
  let nextBatchAt = 0;
  return (peaks, firstBucket) => {
    if (signal?.aborted) return;
    // A proxy encoder retry restarts decoding at bucket zero.
    if (firstBucket === 0) {
      pending.length = 0;
      nextBatchAt = 0;
    }
    if (pending.length === 0) firstPendingBucket = firstBucket;
    pending.push(peaks);
    const now = performance.now();
    if (now < nextBatchAt) return;
    emitApiEvent('media.waveformBatch', {
      requestId,
      peaksPerSecond: WAVEFORM_PEAKS_PER_SECOND,
      firstBucket: firstPendingBucket,
      peaks: Buffer.concat(pending),
    });
    pending.length = 0;
    nextBatchAt = now + 100;
  };
}

/** Prepares a playable copy of an embedded or external audio track. */
async function prepareProxy(
  path: string,
  streamIndex: number,
  signal: AbortSignal | undefined,
  cacheOnly: boolean,
  waveform?: ProxyWaveformRequest
): Promise<MediaAudioProxyResult> {
  if (waveform !== undefined) {
    if (!waveform || !Number.isSafeInteger(waveform.requestId)) {
      throw new TypeError('Expected a waveform request ID');
    }
    assertWaveformChannels(waveform.channels);
  }
  if (!readSetting('convertPreviewAudio')) {
    return {
      ok: false,
      error: {
        kind: 'cancelled',
        message: 'Converting the preview audio is turned off',
      },
    };
  }
  const ffmpeg = cacheOnly ? undefined : await resolvedBinary('ffmpeg');
  if (!cacheOnly && ffmpeg === undefined) return binaryUnavailable('ffmpeg');
  if (signal?.aborted) return cancelledQuery(path);
  try {
    const version = waveform && ffmpeg ? await mediaFileKey(path) : undefined;
    const cached =
      version && waveform
        ? await mediaCache.readWaveform(version, streamIndex, waveform.channels)
        : undefined;
    if (signal?.aborted) return cancelledQuery(path);
    const result = await getAudioProxies().prepare(
      ffmpeg,
      path,
      streamIndex,
      waveform && ffmpeg && !cached
        ? {
            channels: waveform.channels,
            onPeaks: waveformBatchPublisher(waveform.requestId, signal),
          }
        : undefined
    );
    if (signal?.aborted) return cancelledQuery(path);
    if (result.ok) {
      const peaks =
        waveform && result.waveform?.channels === waveform.channels
          ? result.waveform
          : undefined;
      if (
        peaks &&
        version &&
        (await mediaFileKey(path)) === version &&
        !signal?.aborted
      ) {
        await mediaCache.writeWaveform(
          version,
          streamIndex,
          peaks.channels,
          peaks.peaks
        );
      }
      if (signal?.aborted) return cancelledQuery(path);
      return {
        ok: true,
        url: audioProxyUrl(result.value.id),
        ...(peaks && { waveform: peaks }),
      };
    }
    if (cacheOnly) return cancelledQuery(path);
    const error = await classifyQueryFailure(path, result.error);
    logQueryFailure('Converting the preview audio of', path, error);
    return { ok: false, error };
  } catch (error) {
    if (isFfmpegError(error) && error.kind === 'cancelled') {
      return cancelledQuery(path);
    }
    throw error;
  }
}

/**
 * The longest quit waits for the proxies' cleanup: past it the app quits
 * anyway, and the next launch's sweep deletes what is left.
 */
const DISPOSE_AUDIO_PROXIES_TIMEOUT: Milliseconds = 3000;

/**
 * Wires the audio proxies to the app's life — to call once the app is
 * ready: turning the `convertPreviewAudio` setting off stops the
 * conversions in flight at once (the setting exists for performance), quit
 * deletes this launch's proxies, and the folders older launches left
 * behind are swept.
 *
 * Quit is HELD for the deletion, like the jobs' drain (roadmap 5.8): the
 * first `before-quit` hides the windows, closes the streams still serving
 * proxies, lets the store kill a conversion in flight and delete the
 * folder — all of which needs the event loop, since an open file can't go
 * (on Windows, its folder neither) until its handles close — then quits
 * again. Every `before-quit` until then is held too, so another holder
 * finishing first can't quit under it.
 *
 * @returns The quit cleanup handler and a reset for a failed update restart.
 */
export function registerAudioProxies(): {
  disposeOnQuit: (event: Electron.Event) => void;
  resetQuitCleanup: () => void;
} {
  const proxies = getAudioProxies();
  onSettingChange('convertPreviewAudio', (on) => {
    log.info(`Converting the preview audio is now ${on ? 'on' : 'off'}`);
    if (on) return;
    proxies.cancel();
  });
  let disposal: Promise<void> | undefined;
  let disposed = false;
  const disposeOnQuit = (event: Electron.Event) => {
    if (disposed) return;
    event.preventDefault();
    if (disposal) return;
    for (const window of BrowserWindow.getAllWindows()) {
      window.hide();
    }
    const cleanUp = closeProxyStreams()
      .then(() => proxies.dispose())
      .catch((error: unknown) => {
        log.warn('Could not delete the audio proxies:', error);
      });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<void>((resolve) => {
      timer = setTimeout(() => {
        log.warn(
          `Deleting the audio proxies took over ${DISPOSE_AUDIO_PROXIES_TIMEOUT} ms: quitting without waiting`
        );
        resolve();
      }, DISPOSE_AUDIO_PROXIES_TIMEOUT);
    });
    disposal = Promise.race([cleanUp, timeout]).finally(() => {
      clearTimeout(timer);
      disposed = true;
      app.quit();
    });
  };
  void proxies
    .sweep(STALE_AUDIO_PROXY_AGE)
    .then((deleted) => {
      if (deleted.length === 0) return;
      log.debug(
        `Deleted ${deleted.length} old audio proxy folder(s):`,
        deleted
      );
    })
    .catch((error: unknown) => {
      log.warn('Could not delete the old audio proxy folders:', error);
    });
  return {
    disposeOnQuit,
    resetQuitCleanup() {
      disposal = undefined;
      disposed = false;
    },
  };
}

/** IPC arguments are untrusted: a waveform channel count is 1 or 2. */
function assertWaveformChannels(
  channels: unknown
): asserts channels is WaveformChannels {
  if (channels !== 1 && channels !== 2) {
    throw new Error(`Invalid waveform channels: ${JSON.stringify(channels)}`);
  }
}

/** IPC arguments are untrusted: a stream index is a non-negative integer. */
function assertStreamIndex(index: unknown): asserts index is number {
  if (!Number.isInteger(index) || (index as number) < 0) {
    throw new Error(`Invalid stream index: ${JSON.stringify(index)}`);
  }
}

/**
 * The cancellation scope of a query about `path`: the open file's signal —
 * or `undefined` when `path` isn't the open file (any more), which the
 * query answers as `cancelled`.
 */
function openQuery(path: string): { signal: AbortSignal } | undefined {
  if (path !== openPath || !openQueries) return undefined;
  return { signal: openQueries.signal };
}

/** Reads text cues and classifies failures for embedded and external inputs. */
async function querySubtitles(
  path: string,
  streamIndex: number,
  signal?: AbortSignal,
  encoding?: SubtitleEncoding
): Promise<MediaSubtitlesResult> {
  const ffmpeg = await resolvedBinary('ffmpeg');
  if (ffmpeg === undefined) return binaryUnavailable('ffmpeg');
  const startedAt = Date.now();
  try {
    if (encoding) {
      const utf16 =
        encoding === 'utf-16le' || encoding === 'utf-16be'
          ? encoding
          : undefined;
      const raw = await readSubtitleData({ ffmpeg }, path, streamIndex, {
        signal,
        utf16,
        strict: true,
      });
      if (!raw.ok) {
        const error = await classifyQueryFailure(path, raw.error);
        logQueryFailure('Reopening subtitles of', path, error);
        return { ok: false, error };
      }
      const decoded = convertSubtitleToUtf8(
        raw.value,
        utf16 ? 'utf-8' : encoding
      );
      const cues = parseSrt(decoded.bytes.toString('utf8'));
      const sourceEncoding = utf16 ?? decoded.sourceEncoding;
      const context = `Subtitle encoding for ${fileBaseName(path)} stream #${streamIndex}`;
      if (decoded.level === 'warn' || !cues.length) {
        log.warn(`${context}: ${decoded.summary} No replacement staged.`);
        return {
          ok: false,
          error: {
            kind: 'unreadable',
            message: 'Could not decode all cues with this encoding.',
          },
        };
      }
      log[utf16 ? 'info' : decoded.level](
        `${context}: ${utf16 ? 'Converted from ' + utf16 : decoded.summary}`
      );
      return { ok: true, cues, sourceEncoding };
    }
    const result = await readSubtitleStream({ ffmpeg }, path, streamIndex, {
      signal,
    });
    if (result.ok) {
      log.debug(
        `Read ${result.value.length} cue(s) of stream #${streamIndex} of ${path} in ${Date.now() - startedAt} ms`
      );
      return { ok: true, cues: result.value };
    }
    const error = await classifyQueryFailure(path, result.error);
    logQueryFailure('Reading the subtitles of', path, error);
    return { ok: false, error };
  } catch (error) {
    if (isFfmpegError(error) && error.kind === 'cancelled') {
      return cancelledQuery(path);
    }
    throw error;
  }
}

/** The resolved path of a binary, or `undefined` while none resolves. */
async function resolvedBinary(name: BinaryName): Promise<string | undefined> {
  const status = await getBinaryResolver().current();
  return isFfmpegReady(status) ? status[name].path : undefined;
}

/** The `cancelled` query result: the file was closed or replaced. */
function cancelledQuery(path: string): { ok: false; error: MediaQueryError } {
  return {
    ok: false,
    error: { kind: 'cancelled', message: `${path} is no longer the open file` },
  };
}

/** The `binary-unavailable` query result. */
function binaryUnavailable(name: BinaryName): {
  ok: false;
  error: MediaQueryError;
} {
  return {
    ok: false,
    error: {
      kind: 'binary-unavailable',
      message: `No ${name} binary resolves (Settings → FFmpeg)`,
    },
  };
}

/**
 * Maps a layer A query failure onto the contract's kinds. A `failed` run is
 * `not-found` when the file itself is gone (the tool's own message says so
 * too, but `stat` is authoritative), else `unreadable`; a missing or
 * non-runnable binary is `binary-unavailable` (the configured path rotted
 * since the resolver probed it).
 */
async function classifyQueryFailure(
  path: string,
  error: QueryError
): Promise<MediaQueryError> {
  switch (error.kind) {
    case 'binary-missing':
    case 'not-executable':
      return { kind: 'binary-unavailable', message: error.message };
    case 'timeout':
      return { kind: 'timeout', message: error.message };
    case 'failed': {
      const exists = await stat(path).then(
        () => true,
        () => false
      );
      return {
        kind: exists ? 'unreadable' : 'not-found',
        message: error.message,
      };
    }
    default:
      return error.kind satisfies never;
  }
}

// `MediaProbeResult`/`MediaSubtitlesResult` type the handlers above through
// `AppApi['media']`; named here so the helpers' return types read the same.
export type { MediaProbeResult, MediaSubtitlesResult, MediaWaveformResult };

/**
 * Registers `take-media://` as a privileged scheme — MUST run before
 * `app.whenReady()` (Electron's rule for `registerSchemesAsPrivileged`).
 * `standard`: parsed like `http` (a host and a path), `stream`: usable as a
 * media element's source. Nothing else: no `supportFetchAPI` (the page has
 * no reason to read a file's bytes), no `bypassCSP` (the renderer's CSP
 * lists the scheme in `media-src` explicitly).
 */
export function registerMediaScheme(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: MEDIA_URL_SCHEME, privileges: { standard: true, stream: true } },
  ]);
}

/** The answer for any URL the handler refuses to serve. */
function notFound(): Response {
  return new Response(null, { status: 404 });
}

/**
 * Streams `path` as the answer to a media request, honoring its `Range`
 * header: a 206 with `Content-Range` for a satisfiable range, a 200 with the
 * whole file when there is none, a 416 when it can't be satisfied — plus
 * `Accept-Ranges` and the `Content-Type`, so Chromium's media loader knows
 * it may seek by re-requesting ranges. Streamed by hand
 * (`fs.createReadStream` → a web stream): `net.fetch` on the file's `file:`
 * URL, the documented shortcut, answers a ranged request with a 200 of the
 * whole file, and a long video would then be read whole on every seek.
 *
 * @param path - The file to serve: the open file, or one of its audio proxies.
 * @param contentType - Its MIME type.
 * @param request - The media element's request.
 * @param streams - Where to track the file stream while it is open (the
 *   proxies' {@link proxyStreams}), if anywhere.
 * @returns The response to stream back.
 */
async function serveMediaFile(
  path: string,
  contentType: string,
  request: Request,
  streams?: Set<ReadStream>
): Promise<Response> {
  let size: number;
  try {
    size = (await stat(path)).size;
  } catch (error) {
    log.warn(`${path} can no longer be read to serve it:`, error);
    return notFound();
  }
  const range = parseByteRange(request.headers.get('range'), size);
  if (range === 'unsatisfiable') {
    return new Response(null, {
      status: 416,
      headers: { 'Content-Range': `bytes */${size}` },
    });
  }
  const { start, end } = range === 'full' ? { start: 0, end: size - 1 } : range;
  const headers: Record<string, string> = {
    'Accept-Ranges': 'bytes',
    'Content-Type': contentType,
    'Content-Length': String(size === 0 ? 0 : end - start + 1),
  };
  if (range !== 'full') {
    headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
  }
  if (size === 0) {
    return new Response(null, { status: 200, headers });
  }
  const stream = createReadStream(path, { start, end });
  if (streams) {
    streams.add(stream);
    stream.once('close', () => streams.delete(stream));
  }
  return new Response(Readable.toWeb(stream), {
    status: range === 'full' ? 200 : 206,
    headers,
  });
}

/**
 * Serves the open file through `take-media://` — the media namespace's
 * outbound side, to call once the app is ready. Only a URL naming EXACTLY
 * the open path resolves (a stale URL of a since-closed file gets a 404, so
 * does a file that vanished since), plus the URLs of its ready audio
 * proxies (`take-media://proxy/<id>` — deleted, and so 404, once the file
 * closes); see {@link serveMediaFile} for how.
 */
export function registerMediaProtocol(): void {
  protocol.handle(MEDIA_URL_SCHEME, (request) => {
    const proxyId = audioProxyUrlId(request.url);
    if (proxyId !== undefined) {
      const proxy = getAudioProxies().lookup(proxyId);
      if (!proxy) {
        // Normal for a closed file's late request, like below.
        log.debug(
          `Refused a media request for ${request.url}: no such audio proxy`
        );
        return notFound();
      }
      return serveMediaFile(proxy.path, proxy.mimeType, request, proxyStreams);
    }
    const path = mediaUrlPath(request.url);
    if (path === undefined || path !== openPath) {
      // Normal for a closed file's late request; anything else is the page
      // asking for a file it was never given.
      log.debug(
        `Refused a media request for ${request.url}: not the open file`
      );
      return notFound();
    }
    return serveMediaFile(path, videoMimeType(path), request);
  });
}
