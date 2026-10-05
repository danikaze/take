import { createReadStream } from 'node:fs';
import { access, constants, stat } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { Readable } from 'node:stream';

import { protocol } from 'electron';

import {
  isFfmpegError,
  probeMedia,
  readSubtitleStream,
  readWaveform,
} from '@main/ffmpeg';
import type { QueryError } from '@main/ffmpeg';
import { log } from '@main/logs';
import type { BinaryName } from '@shared/api';
import { MEDIA_URL_SCHEME, mediaUrlPath } from '@shared/api';
import type {
  AppApi,
  MediaOpenErrorKind,
  MediaOpenResult,
  MediaProbeResult,
  MediaQueryError,
  MediaSubtitlesResult,
  MediaWaveformResult,
} from '@shared/api';
import type { WaveformChannels } from '@shared/media';
import { parseByteRange } from '@shared/utils/byte-range';
import { fileBaseName } from '@shared/utils/file-path';
import { videoMimeType } from '@shared/utils/video-file';

import { getBinaryResolver } from './ffmpeg';

/**
 * Path of THE open media file — what `media.open` accepted last, forgotten
 * by `media.close`. The `take-media://` handler serves this path and nothing
 * else: the renderer never sees Node, and this keeps it from streaming an
 * arbitrary file by building a URL for it. `undefined` until a file opens.
 */
let openPath: string | undefined;

/**
 * Aborts every outstanding query about the open file — the running probe,
 * later the cue reads (roadmap 5.6: one controller per loaded file). Replaced
 * by `open`, dropped by `close`: a query's lifetime is its file's, so the
 * renderer never needs a "cancel" call of its own.
 */
let openQueries: AbortController | undefined;

/** Forgets the open file: its URL stops resolving and its queries abort. */
function forgetOpenFile(): void {
  openQueries?.abort();
  openQueries = undefined;
  openPath = undefined;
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

/**
 * Implementations of the `media` API namespace (contract in
 * `src/shared/api/media.ts`): main's knowledge of the open file. Thin by
 * design — validate the untrusted path, describe it, remember it for the
 * protocol handler below. Typing the object as `AppApi['media']` keeps it in
 * sync with the contract.
 */
export const mediaHandlers: AppApi['media'] = {
  async open(path) {
    assertMediaPath(path);
    const result = await describeMediaFile(path);
    // Only a successful open replaces the open file: a failed one leaves the
    // renderer on the previous file, which must stay served and probed.
    if (result.ok) {
      forgetOpenFile();
      openPath = path;
      openQueries = new AbortController();
      log.info(`Opened ${path}`);
    } else {
      log.warn(
        `Could not open ${path} (${result.error.kind}): ${result.error.message}`
      );
    }
    return result;
  },

  async close() {
    if (openPath !== undefined) {
      log.info(`Closed ${openPath}`);
    }
    forgetOpenFile();
  },

  async probe(path) {
    assertMediaPath(path);
    const query = openQuery(path);
    if (!query) return cancelledQuery(path);
    const ffprobe = await resolvedBinary('ffprobe');
    if (ffprobe === undefined) return binaryUnavailable('ffprobe');
    const startedAt = Date.now();
    try {
      const result = await probeMedia({ ffprobe }, path, query);
      if (result.ok) {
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

  async readSubtitles(path, streamIndex) {
    assertMediaPath(path);
    assertStreamIndex(streamIndex);
    const query = openQuery(path);
    if (!query) return cancelledQuery(path);
    const ffmpeg = await resolvedBinary('ffmpeg');
    if (ffmpeg === undefined) return binaryUnavailable('ffmpeg');
    const startedAt = Date.now();
    try {
      const result = await readSubtitleStream(
        { ffmpeg },
        path,
        streamIndex,
        query
      );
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
  },

  async readWaveform(path, streamIndex, channels) {
    assertMediaPath(path);
    assertStreamIndex(streamIndex);
    assertWaveformChannels(channels);
    const query = openQuery(path);
    if (!query) return cancelledQuery(path);
    const ffmpeg = await resolvedBinary('ffmpeg');
    if (ffmpeg === undefined) return binaryUnavailable('ffmpeg');
    const startedAt = Date.now();
    try {
      const result = await readWaveform({ ffmpeg }, path, streamIndex, {
        channels,
        signal: query.signal,
      });
      if (result.ok) {
        log.debug(
          `Read the ${channels}-channel waveform of stream #${streamIndex} of ${path} in ${Date.now() - startedAt} ms`
        );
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
  },
};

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

/** The resolved path of a binary, or `undefined` while none resolves. */
async function resolvedBinary(name: BinaryName): Promise<string | undefined> {
  const status = await getBinaryResolver().current();
  return status[name].path !== undefined && status[name].version !== undefined
    ? status[name].path
    : undefined;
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
      message: `No ${name} binary resolves (Settings → Advanced)`,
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
 * `Accept-Ranges` and a `Content-Type` from the extension, so Chromium's
 * media loader knows it may seek by re-requesting ranges. Streamed by hand
 * (`fs.createReadStream` → a web stream): `net.fetch` on the file's `file:`
 * URL, the documented shortcut, answers a ranged request with a 200 of the
 * whole file, and a long video would then be read whole on every seek.
 *
 * @param path - The open file's path.
 * @param request - The media element's request.
 * @returns The response to stream back.
 */
async function serveMediaFile(
  path: string,
  request: Request
): Promise<Response> {
  let size: number;
  try {
    size = (await stat(path)).size;
  } catch (error) {
    log.warn(`The open file ${path} can no longer be read:`, error);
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
    'Content-Type': videoMimeType(path),
    'Content-Length': String(size === 0 ? 0 : end - start + 1),
  };
  if (range !== 'full') {
    headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
  }
  if (size === 0) {
    return new Response(null, { status: 200, headers });
  }
  return new Response(Readable.toWeb(createReadStream(path, { start, end })), {
    status: range === 'full' ? 200 : 206,
    headers,
  });
}

/**
 * Serves the open file through `take-media://` — the media namespace's
 * outbound side, to call once the app is ready. Only a URL naming EXACTLY
 * the open path resolves (a stale URL of a since-closed file gets a 404, so
 * does a file that vanished since); see {@link serveMediaFile} for how.
 */
export function registerMediaProtocol(): void {
  protocol.handle(MEDIA_URL_SCHEME, (request) => {
    const path = mediaUrlPath(request.url);
    if (path === undefined || path !== openPath) {
      // Normal for a closed file's late request; anything else is the page
      // asking for a file it was never given.
      log.debug(
        `Refused a media request for ${request.url}: not the open file`
      );
      return notFound();
    }
    return serveMediaFile(path, request);
  });
}
