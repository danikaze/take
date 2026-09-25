import type { FfmpegError } from './ffmpeg-error';

/**
 * Why a media QUERY (a probe, a subtitle read) could not answer: the binary
 * is gone or not runnable (`binary-missing`, `not-executable`), the run
 * exited non-zero or printed nothing usable (`failed` — corrupt, not media,
 * vanished, a stream ffmpeg can't convert; the message carries the stderr
 * tail), or it never finished (`timeout`). A cancellation is NOT a kind:
 * queries rethrow it (the caller closed or replaced the file).
 */
export type QueryErrorKind =
  'binary-missing' | 'not-executable' | 'failed' | 'timeout';

/** An expected query failure, as data. */
export type QueryError = {
  /** The classified cause. */
  kind: QueryErrorKind;
  /** The detail (the runner's message, ffmpeg's stderr tail), for logs. */
  message: string;
};

/**
 * Maps a runner failure onto the query kinds — the ONE mapping every query
 * of this layer uses. `cancelled` is the caller's business and must be
 * rethrown before calling this.
 *
 * @param error - The runner's error, not `cancelled`.
 * @returns The classified failure.
 */
export function classifyQueryFailure(error: FfmpegError): QueryError {
  switch (error.kind) {
    case 'binary-missing':
      return { kind: 'binary-missing', message: error.message };
    case 'spawn':
      return { kind: 'not-executable', message: error.message };
    case 'timeout':
      return { kind: 'timeout', message: error.message };
    case 'exit':
      return {
        kind: 'failed',
        message:
          error.stderrTail === ''
            ? error.message
            : `${error.message}: ${error.stderrTail}`,
      };
    case 'cancelled':
      // Rethrown by every caller before reaching here; typed for exhaustiveness.
      return { kind: 'failed', message: error.message };
    default:
      return error.kind satisfies never;
  }
}
