/**
 * Returns the singular or plural form of a word based on the count. Picks the
 * WORD only — the caller renders the count itself (`` `${n} ${plural(n, 'cue',
 * 'cues')}` ``).
 *
 * @param count - The number to determine singular or plural form.
 * @param singular - Singular form of the word.
 * @param plural - Plural form of the word.
 * @param zero - Form to use when count is zero. Defaults to plural.
 * @returns The appropriate form of the word based on the count.
 */
export function plural(
  count: number,
  singular: string,
  plural: string,
  zero = plural
): string {
  return count === 1 ? singular : count === 0 ? zero : plural;
}
