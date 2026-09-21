/**
 * Why a binary run failed (see {@link FfmpegError}): the binary isn't there
 * (`binary-missing` — spawn's `ENOENT`, which arrives as the child's
 * `error` EVENT, not as an exit code), the OS refused to start it (`spawn`
 * — `EACCES` on a non-executable file or a directory, and any other spawn
 * error), it ran and exited non-zero (`exit`, with the code and a stderr
 * tail), the caller aborted it (`cancelled`), or it outlived its time
 * budget (`timeout`).
 */
export type FfmpegErrorKind =
  'binary-missing' | 'spawn' | 'exit' | 'cancelled' | 'timeout';

/** Optional details of an {@link FfmpegError}. */
export type FfmpegErrorDetails = {
  /** The child's exit code, for `exit` (absent when a signal killed it). */
  exitCode?: number;
  /** The last lines the child wrote to stderr, for `exit` (its own account of the failure). */
  stderrTail?: string;
  /** The underlying error (the spawn `error` event's), for `binary-missing`/`spawn`. */
  cause?: unknown;
};

/**
 * The typed error the untyped runner (`spawn-binary.ts`) throws, and the
 * typed feature functions of this layer catch and map to their result
 * unions. `kind` is what callers switch on; `message` is for logs.
 */
export class FfmpegError extends Error {
  /** The classified cause (see {@link FfmpegErrorKind}). */
  readonly kind: FfmpegErrorKind;
  /** The child's exit code, for `exit`. */
  readonly exitCode: number | undefined;
  /** The last stderr lines, for `exit` (`''` otherwise). */
  readonly stderrTail: string;

  /**
   * @param kind - The classified cause.
   * @param message - A human-readable description, for logs.
   * @param details - Exit code, stderr tail and/or the underlying error.
   */
  constructor(
    kind: FfmpegErrorKind,
    message: string,
    details: FfmpegErrorDetails = {}
  ) {
    super(message, details.cause === undefined ? {} : { cause: details.cause });
    this.name = 'FfmpegError';
    this.kind = kind;
    this.exitCode = details.exitCode;
    this.stderrTail = details.stderrTail ?? '';
  }
}

/**
 * Whether a caught value is an {@link FfmpegError}.
 *
 * @param error - The caught value.
 * @returns `true` for an {@link FfmpegError}.
 */
export function isFfmpegError(error: unknown): error is FfmpegError {
  return error instanceof FfmpegError;
}
