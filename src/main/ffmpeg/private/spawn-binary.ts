import { spawn } from 'node:child_process';
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import type { Readable } from 'node:stream';

import { log } from '@main/logs';
import type { Milliseconds } from '@shared/types';

import { FfmpegError } from './ffmpeg-error';

/** Options of {@link spawnBinary}. */
export type SpawnBinaryOptions = {
  /** Aborting stops the child (see `gracefulStop`); the run then rejects with kind `cancelled`. */
  signal?: AbortSignal;
  /** Kills the child after this long; the run then rejects with kind `timeout`. */
  timeout?: Milliseconds;
  /**
   * How an abort stops the child. With it, the abort writes ffmpeg's
   * graceful `q` to stdin — ffmpeg stops reading, flushes, writes the
   * trailers and exits 0 — and only kills a child still alive after this
   * long (one that isn't listening); without it (the default, for queries
   * that write nothing to disk) an abort kills at once. The outcome is
   * `cancelled` either way: the abort flag decides, never the exit code.
   */
  gracefulStop?: Milliseconds;
  /** Called with every complete line the child writes to stdout (ignored with `onStdoutData`). */
  onStdout?: (line: string) => void;
  /**
   * Called with every raw chunk the child writes to stdout — for BINARY
   * output (PCM samples), where line splitting and UTF-8 decoding would
   * corrupt the bytes. When given, `onStdout` is not called.
   */
  onStdoutData?: (chunk: Buffer) => void;
  /** Called with every complete line the child writes to stderr. */
  onStderr?: (line: string) => void;
};

/**
 * How many trailing stderr lines an `exit` error carries — enough for
 * ffmpeg's own account of a failure, bounded so a chatty run can't grow it
 * without limit.
 */
export const STDERR_TAIL_LINES = 40;

/**
 * Feeds a child stream to `onLine`, one complete line at a time: the stream
 * is decoded as UTF-8 by Node's own `StringDecoder` (so a multibyte
 * character split across two chunks still decodes as one), and `readline`
 * splits on `\n`, `\r\n` AND a bare `\r` — which ffmpeg's `-stats` uses to
 * redraw its progress line. Resolves once the stream ends and its final
 * (unterminated) line, if any, was delivered.
 */
async function readLines(
  stream: Readable,
  onLine: (line: string) => void
): Promise<void> {
  stream.setEncoding('utf8');
  const lines = createInterface({ input: stream, crlfDelay: Infinity });
  lines.on('line', onLine);
  await once(lines, 'close');
}

/**
 * Feeds a child stream's raw chunks to `onData` — binary output, no
 * decoding. Resolves once the stream closed.
 */
async function readBytes(
  stream: Readable,
  onData: (chunk: Buffer) => void
): Promise<void> {
  stream.on('data', onData);
  await once(stream, 'close');
}

/**
 * The untyped runner every feature function of this layer is built on:
 * spawns `binary` with an args ARRAY — never a shell string, so a file name
 * with spaces, quotes or `$` is one argument and nothing gets interpreted —
 * hidden on Windows, streaming stdout and stderr line by line (or stdout as raw bytes through
 * `onStdoutData`, for binary output), and settling
 * ONLY through {@link FfmpegError}s: `binary-missing` (the path doesn't
 * exist), `spawn` (the OS wouldn't start it), `exit` (a non-zero code, with
 * the stderr tail), `cancelled` (the `signal` fired) or `timeout`. A
 * zero exit resolves. stdin is piped for the graceful `q` an abort writes
 * under `gracefulStop` — the cross-platform stop, since `child.kill()` is
 * `TerminateProcess` on Windows, with no signal to catch.
 *
 * @param binary - Path of the executable.
 * @param args - Its arguments, one per element.
 * @param options - Cancellation, time budget and the line callbacks.
 * @returns Resolves when the child exits with code 0.
 * @example
 * ```ts
 * const lines: string[] = [];
 * await spawnBinary('/opt/homebrew/bin/ffmpeg', ['-version'], {
 *   timeout: 5_000,
 *   onStdout: (line) => lines.push(line),
 * });
 * ```
 */
export async function spawnBinary(
  binary: string,
  args: readonly string[],
  options: SpawnBinaryOptions = {}
): Promise<void> {
  const { signal, timeout, gracefulStop, onStdout, onStdoutData, onStderr } =
    options;
  if (signal?.aborted) {
    throw new FfmpegError(
      'cancelled',
      `${binary} was cancelled before starting`
    );
  }

  const child: ChildProcessWithoutNullStreams = spawn(binary, [...args], {
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  const stderrTail: string[] = [];
  const collectStderr = (line: string): void => {
    stderrTail.push(line);
    if (stderrTail.length > STDERR_TAIL_LINES) {
      stderrTail.shift();
    }
    onStderr?.(line);
  };

  let timedOut = false;
  let aborted = false;
  const kill = (): void => {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill('SIGKILL');
    }
  };
  let graceTimer: ReturnType<typeof setTimeout> | undefined;
  const onAbort = (): void => {
    aborted = true;
    if (gracefulStop === undefined || child.stdin.destroyed) {
      kill();
      return;
    }
    child.stdin.write('q\n');
    graceTimer = setTimeout(() => {
      if (child.exitCode !== null || child.signalCode !== null) return;
      // ffmpeg normally honors `q` in well under a second; one that
      // doesn't may leave a truncated output behind.
      log.warn(
        `${binary} ignored the request to stop: killed after ${gracefulStop} ms`
      );
      kill();
    }, gracefulStop);
  };
  signal?.addEventListener('abort', onAbort, { once: true });
  const timer =
    timeout === undefined
      ? undefined
      : setTimeout(() => {
          timedOut = true;
          kill();
        }, timeout);

  // A spawn failure (ENOENT, EACCES) arrives as the `error` event; `close`
  // still follows, so the outcome is decided there, once, with the error
  // remembered — a hand-rolled promise, because `events.once(child,
  // 'close')` would reject on that very `error` event. The stdio readers
  // are awaited too: `close` guarantees the streams ended, and the readers'
  // own `close` that every buffered line was delivered.
  let spawnError: NodeJS.ErrnoException | undefined;
  child.on('error', (error: NodeJS.ErrnoException) => {
    spawnError = error;
  });
  child.stdin.on('error', () => {
    // The child may exit without reading stdin; an EPIPE here is noise.
  });
  const closed = new Promise<[number | null, NodeJS.Signals | null]>(
    (resolve) => {
      child.on('close', (code, killSignal) => resolve([code, killSignal]));
    }
  );

  try {
    const [[code, killSignal]] = await Promise.all([
      closed,
      onStdoutData
        ? readBytes(child.stdout, onStdoutData)
        : readLines(child.stdout, (line) => onStdout?.(line)),
      readLines(child.stderr, collectStderr),
    ]);

    if (spawnError) {
      const detail = spawnError.code ?? spawnError.message;
      if (spawnError.code === 'ENOENT') {
        throw new FfmpegError('binary-missing', `${binary}: ${detail}`, {
          cause: spawnError,
        });
      }
      throw new FfmpegError('spawn', `${binary}: could not start (${detail})`, {
        cause: spawnError,
      });
    }
    if (aborted) {
      throw new FfmpegError('cancelled', `${binary} was cancelled`);
    }
    if (timedOut) {
      throw new FfmpegError(
        'timeout',
        `${binary} did not finish within ${timeout}ms`
      );
    }
    if (code === 0) return;
    const tail = stderrTail.join('\n');
    throw new FfmpegError(
      'exit',
      code === null
        ? `${binary} was terminated by ${killSignal ?? 'a signal'}`
        : `${binary} exited with code ${code}`,
      { exitCode: code ?? undefined, stderrTail: tail }
    );
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
    if (graceTimer !== undefined) {
      clearTimeout(graceTimer);
    }
    signal?.removeEventListener('abort', onAbort);
  }
}
