/**
 * Runtime type guard for one of a fixed set of string literals — the shared
 * implementation behind every "is this string one of these allowed values"
 * check (job types, API event names, setting enums).
 *
 * @typeParam T - The literal union of allowed values.
 * @param values - The allowed values.
 * @returns A predicate narrowing `value` to `T`.
 */
export function isOneOf<T extends string>(
  values: readonly T[]
): (value: unknown) => value is T {
  return (value: unknown): value is T =>
    typeof value === 'string' && (values as readonly string[]).includes(value);
}
