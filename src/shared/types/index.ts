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

/** A data size expressed in bytes. */
export type Bytes = number;
