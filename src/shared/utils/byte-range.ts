/**
 * Pure parsing of an HTTP `Range` request header against a resource of a
 * known size — the `take-media://` handler (`src/main/api/media.ts`) answers
 * the `<video>` element's range requests with it, since Chromium's media
 * loader only seeks through partial (206) responses. Environment-agnostic
 * (no `node:http`), so it's unit-tested under vitest like every
 * `@shared/utils` helper. Single ranges only — all Chromium's media loader
 * ever sends; anything else is ignored, as RFC 9110 allows (`full`).
 */

/** An inclusive byte range within a resource. */
export type ByteRange = {
  /** First byte, 0-based. */
  start: number;
  /** Last byte, inclusive. */
  end: number;
};

/**
 * What a `Range` header asks for: a satisfiable {@link ByteRange} (clamped
 * to the resource — answer 206), `full` when there is no usable range (no
 * header, or one to ignore: malformed, several ranges, end before start —
 * answer 200 with the whole resource), or `unsatisfiable` (answer 416): the
 * range starts past the end, asks for zero trailing bytes, or the resource
 * is empty.
 */
export type ByteRangeRequest = ByteRange | 'full' | 'unsatisfiable';

/** A single `bytes=` range: `<first>-<last>`, `<first>-`, or `-<suffix>`. */
const RANGE_PATTERN = /^bytes=(\d*)-(\d*)$/;

/**
 * Parses a `Range` request header for a resource `size` bytes long.
 *
 * @param header - The header's value, or `null`/`undefined` when absent.
 * @param size - The resource's size in bytes.
 * @returns See {@link ByteRangeRequest}.
 * @example
 * ```ts
 * parseByteRange('bytes=0-', 1000); // { start: 0, end: 999 }
 * parseByteRange('bytes=-100', 1000); // { start: 900, end: 999 }
 * parseByteRange('bytes=1000-', 1000); // 'unsatisfiable'
 * parseByteRange(null, 1000); // 'full'
 * ```
 */
export function parseByteRange(
  header: string | null | undefined,
  size: number
): ByteRangeRequest {
  if (header === null || header === undefined) return 'full';
  const match = RANGE_PATTERN.exec(header.trim());
  if (!match) return 'full';
  const first = match[1] ?? '';
  const last = match[2] ?? '';
  if (first === '' && last === '') return 'full';
  if (size <= 0) return 'unsatisfiable';
  if (first === '') {
    // A suffix range: the last `last` bytes.
    const suffix = Number(last);
    if (suffix === 0) return 'unsatisfiable';
    return { start: Math.max(0, size - suffix), end: size - 1 };
  }
  const start = Number(first);
  if (start >= size) return 'unsatisfiable';
  if (last === '') return { start, end: size - 1 };
  const end = Number(last);
  if (end < start) return 'full';
  return { start, end: Math.min(end, size - 1) };
}
