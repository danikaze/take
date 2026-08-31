/**
 * Aliases for common unit-bearing primitive types.
 *
 * Properties carry the unit in their type, not in their name:
 * `duration?: Seconds`, never `durationSeconds?: number` — see
 * CODING_STANDARDS.md "Unit-bearing values". The aliases are documentation
 * (TypeScript aliases are structural, so a plain `number` still assigns);
 * their value is that hover/autocomplete states the unit everywhere the
 * property appears, defined once here.
 */

/** A duration or timestamp expressed in seconds. */
export type Seconds = number;

/** A duration or timestamp expressed in milliseconds. */
export type Milliseconds = number;

/** A data size expressed in bytes. */
export type Bytes = number;

/** A length expressed in pixels. */
export type Pixels = number;

/** A frame size as `[width, height]`, both in pixels. */
export type Resolution = [width: Pixels, height: Pixels];

/** A frequency expressed in hertz (e.g. an audio sample rate: `48000`). */
export type Hertz = number;

/** A data rate expressed in bits per second (e.g. `320000` = 320 kb/s). */
export type BitsPerSecond = number;

/** A video frame rate expressed in frames per second (e.g. `23.976`). */
export type FramesPerSecond = number;
