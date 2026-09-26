import type { Bytes, Milliseconds } from '@shared/types';

/**
 * One block of ffmpeg's `-progress` stream (see {@link createProgressParser}):
 * the fields the app uses, already typed. Everything ffmpeg prints that the
 * app doesn't show (`bitrate`, `dup_frames`, …) is dropped here.
 */
export type ProgressBlock = {
  /** Position reached in the output, when ffmpeg reported a valid one. */
  outTime?: Milliseconds;
  /** Bytes written so far, over every output of the run. */
  totalSize?: Bytes;
  /** Processing speed relative to real time (`2.5` = 2.5×); absent while ffmpeg prints `N/A`. */
  speed?: number;
  /** `true` for the run's final block (`progress=end`). */
  end: boolean;
};

/** What {@link createProgressParser} returns. */
export type ProgressParser = {
  /**
   * Feeds one line of the progress stream.
   *
   * @param line - The next stdout line.
   * @returns The block this line completed — only a `progress=` line does.
   */
  push(line: string): ProgressBlock | undefined;
};

/**
 * A non-negative integer field (`out_time_us`, `total_size`); `undefined`
 * for `N/A`, a negative (ffmpeg prints garbage before the first packet) or
 * anything else that isn't a number.
 */
function parseNonNegativeInteger(
  value: string | undefined
): number | undefined {
  if (value === undefined || !/^\d+$/.test(value)) return undefined;
  return Number(value);
}

/**
 * A microsecond field as milliseconds. Both `out_time_us` and `out_time_ms`
 * hold MICROSECONDS — the latter is misnamed in every ffmpeg that prints it —
 * so one parser serves the two.
 */
function parseMicroseconds(
  value: string | undefined
): Milliseconds | undefined {
  const microseconds = parseNonNegativeInteger(value);
  return microseconds === undefined
    ? undefined
    : Math.round(microseconds / 1000);
}

/** ffmpeg's clock format, `HH:MM:SS.ffffff` (the `out_time` field). */
const CLOCK = /^(\d+):(\d\d):(\d\d)(?:\.(\d+))?$/;

/** The `out_time` clock as milliseconds; `undefined` for a negative or malformed one. */
function parseClock(value: string | undefined): Milliseconds | undefined {
  const match = value === undefined ? null : CLOCK.exec(value);
  if (!match) return undefined;
  const [, hours, minutes, seconds, fraction = ''] = match;
  const milliseconds = Math.round(Number(`0.${fraction || '0'}`) * 1000);
  return (
    Number(hours) * 3_600_000 +
    Number(minutes) * 60_000 +
    Number(seconds) * 1000 +
    milliseconds
  );
}

/** The `speed` field (`2.5x`, ` 2.5x`, `1.2e+03x`); `undefined` for `N/A`. */
function parseSpeed(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const speed = Number(value.replace(/x$/, ''));
  return Number.isFinite(speed) && speed >= 0 ? speed : undefined;
}

/** Maps a block's collected fields onto a {@link ProgressBlock}. */
function toBlock(
  fields: ReadonlyMap<string, string>,
  end: boolean
): ProgressBlock {
  const block: ProgressBlock = { end };
  const outTime =
    parseMicroseconds(fields.get('out_time_us')) ??
    parseMicroseconds(fields.get('out_time_ms')) ??
    parseClock(fields.get('out_time'));
  if (outTime !== undefined) {
    block.outTime = outTime;
  }
  const totalSize = parseNonNegativeInteger(fields.get('total_size'));
  if (totalSize !== undefined) {
    block.totalSize = totalSize;
  }
  const speed = parseSpeed(fields.get('speed'));
  if (speed !== undefined) {
    block.speed = speed;
  }
  return block;
}

/**
 * Creates a parser for ffmpeg's `-progress pipe:1` stream: `key=value`
 * lines, one block at a time, each closed by a `progress=continue` (or, for
 * the last one, `progress=end`) line. Incremental — the runner's lines go
 * straight in — and pure. Exported for its unit tests as much as for the
 * operation.
 *
 * @returns The parser.
 * @example
 * ```ts
 * const parser = createProgressParser();
 * for (const line of lines) {
 *   const block = parser.push(line);
 *   if (block) console.log(block.outTime, block.end);
 * }
 * ```
 */
export function createProgressParser(): ProgressParser {
  let fields = new Map<string, string>();
  return {
    push(line) {
      const separator = line.indexOf('=');
      if (separator === -1) return undefined;
      const key = line.slice(0, separator).trim();
      const value = line.slice(separator + 1).trim();
      if (key !== 'progress') {
        fields.set(key, value);
        return undefined;
      }
      const block = toBlock(fields, value === 'end');
      fields = new Map();
      return block;
    },
  };
}
