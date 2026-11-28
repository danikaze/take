import type { SubtitleCue } from '@shared/media';

/** One language per cue index and the display order of matched languages. */
export type CueLanguages = {
  byCue: readonly (string | undefined)[];
  order: readonly string[];
};

/** A searchable subtitle source, in stream-index order. */
export type CueLanguageSource = {
  key: number | string;
  language: string;
  texts: ReadonlySet<string>;
};

const cueTextIndexes = new WeakMap<
  readonly SubtitleCue[],
  ReadonlySet<string>
>();

/** Reuses the text index for cue snapshots that have not changed. */
export function indexCueTexts(
  cues: readonly SubtitleCue[]
): ReadonlySet<string> {
  const existing = cueTextIndexes.get(cues);
  if (existing) {
    return existing;
  }
  const texts = new Set(cues.map(({ text }) => text));
  cueTextIndexes.set(cues, texts);
  return texts;
}

/**
 * Matches exact cue text to another track. After a source matches, try it
 * first on subsequent cues, in discovery order. Display order follows the
 * order of the source streams.
 */
export function matchCueLanguages(
  cues: readonly SubtitleCue[],
  target: number | string,
  sources: readonly CueLanguageSource[]
): CueLanguages | undefined {
  const candidates = sources.filter(({ key }) => key !== target);
  const preferred: CueLanguageSource[] = [];
  const byCue = cues.map(({ text }) => {
    if (!text.trim()) return undefined;
    const known = preferred.find((source) => source.texts.has(text));
    if (known) return known.language;

    const index = candidates.findIndex((source) => source.texts.has(text));
    const found = candidates[index];
    if (!found) return undefined;
    preferred.push(found);
    candidates.splice(index, 1);
    return found.language;
  });
  if (preferred.length === 0) return undefined;
  const matched = new Set(preferred);
  const order = new Set(
    sources
      .filter((source) => matched.has(source))
      .map(({ language }) => language)
  );
  return { byCue, order: [...order] };
}
