import { createReadStream } from 'node:fs';
import { access, constants, stat } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { Readable } from 'node:stream';

import { protocol } from 'electron';

import { MEDIA_URL_SCHEME, mediaUrlPath } from '@shared/api';
import type { AppApi, MediaOpenErrorKind, MediaOpenResult } from '@shared/api';
import { parseByteRange } from '@shared/utils/byte-range';
import { fileBaseName } from '@shared/utils/file-path';
import { videoMimeType } from '@shared/utils/video-file';

/**
 * Path of THE open media file — what `media.open` accepted last, forgotten
 * by `media.close`. The `take-media://` handler serves this path and nothing
 * else: the renderer never sees Node, and this keeps it from streaming an
 * arbitrary file by building a URL for it. `undefined` until a file opens.
 */
let openPath: string | undefined;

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
    if (result.ok) {
      openPath = path;
    }
    return result;
  },

  async close() {
    openPath = undefined;
  },
};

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
  } catch {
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
    if (path === undefined || path !== openPath) return notFound();
    return serveMediaFile(path, request);
  });
}
