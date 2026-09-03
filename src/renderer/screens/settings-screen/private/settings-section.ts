import type { FC } from 'react';

/** Props every settings section component receives from the screen. */
export type SettingsSectionProps = {
  /** The filter text typed under the index (empty = show everything). */
  query: string;
};

/**
 * One settings section's registration: what the screen needs to index,
 * filter, and render it. Each `private/settings-<section>.tsx` file exports
 * its own manifest next to its component, keeping a section's searchable
 * text and its rows in one place.
 */
export type SettingsSectionDef = {
  /** Stable id, driving the index and the scroll spy. */
  id: string;
  /** The section's name — index button text and a match-all search term. */
  label: string;
  /**
   * The DISPLAYED text of each row (label + hint) — keep in sync with the
   * UI. A section is listed while any row (or the label, or an
   * `alsoMatches` term) matches; the section component hides the rows that
   * don't.
   */
  rows: readonly string[];
  /**
   * Hidden search terms: words related to the section's topic that appear
   * nowhere in its UI ("night mode", "concurrency"). Matching one behaves
   * like matching the label — the whole section shows.
   */
  alsoMatches?: readonly string[];
  /** Renders the section's settings group. */
  View: FC<SettingsSectionProps>;
};

/**
 * Whether a filter query matches any of the given texts
 * (case-insensitive substring; an empty query matches everything).
 *
 * @param query - The raw filter text.
 * @param texts - The candidate texts (a section label, row texts, …).
 * @returns `true` when the query is empty or contained in some text.
 */
function matchesFilter(query: string, ...texts: string[]): boolean {
  const needle = query.trim().toLowerCase();
  if (needle === '') return true;
  return texts.some((text) => text.toLowerCase().includes(needle));
}

/**
 * Whether a whole section stays listed under the query: its label, a hidden
 * `alsoMatches` term, or any row's displayed text matches.
 *
 * @param query - The raw filter text.
 * @param section - The section's manifest.
 * @returns `true` when the section should render (and appear in the index).
 */
export function sectionMatches(
  query: string,
  section: SettingsSectionDef
): boolean {
  return matchesFilter(
    query,
    section.label,
    ...(section.alsoMatches ?? []),
    ...section.rows
  );
}

/**
 * Whether one row is visible under the query: its own displayed text
 * matches, or the whole section matched by name/topic (label or
 * `alsoMatches`) — then every row shows.
 *
 * @param query - The raw filter text.
 * @param section - The manifest of the section holding the row.
 * @param rowText - The row's displayed text (an entry of `section.rows`).
 * @returns `true` when the row should render.
 */
export function rowMatches(
  query: string,
  section: SettingsSectionDef,
  rowText: string
): boolean {
  return matchesFilter(
    query,
    section.label,
    ...(section.alsoMatches ?? []),
    rowText
  );
}
