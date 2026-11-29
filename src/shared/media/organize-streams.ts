import type { StreamNamingMode } from '@shared/api';
import { MERGED_SUBTITLE_LANGUAGE } from '@shared/jobs';
import type { StreamDescriptor } from '@shared/media';

import { ISO_639_1_LANGUAGE_NAMES } from './stream-languages';

const languageNames = new Intl.DisplayNames('en', {
  type: 'language',
  fallback: 'none',
});

function resolveLanguage(
  tag?: string
): { code: string; name: string } | undefined {
  if (!tag) return undefined;
  try {
    const base = tag.split('-')[0];
    const locale = new Intl.Locale(tag);
    const code = base === 'tw' || base === 'twi' ? 'tw' : locale.language;
    if (['und', 'zxx', 'mis', MERGED_SUBTITLE_LANGUAGE].includes(code))
      return undefined;
    const name = ISO_639_1_LANGUAGE_NAMES[code] ?? languageNames.of(code);
    return name ? { code, name } : undefined;
  } catch {
    return undefined;
  }
}

/** Plans edits while keeping each type in its original set of stream positions. */
export function organizeStreamRows(
  streams: readonly StreamDescriptor[],
  preferences: readonly string[],
  options: {
    nameStreams: StreamNamingMode;
    removeTitleMatches?: readonly string[];
    purge: { audio: boolean; subtitle: boolean };
  },
  stagedRemovals: ReadonlyMap<number, string>
): {
  ordered: StreamDescriptor[];
  titles: [index: number, title: string][];
  removals: StreamDescriptor[];
} {
  const priorities = new Map(preferences.map((code, index) => [code, index]));
  const titleMatches =
    options.removeTitleMatches
      ?.map((text) => text.trim().toLowerCase())
      .filter(Boolean) ?? [];
  const titles: [number, string][] = [];
  const removals: StreamDescriptor[] = [];
  const groups = {
    audio: [] as RankedStream[],
    subtitle: [] as RankedStream[],
  };

  type RankedStream = {
    stream: StreamDescriptor;
    rank: number;
    languageTag?: string;
    titleRank: number;
  };
  for (const stream of streams) {
    if (stream.readonly || stagedRemovals.has(stream.index)) continue;
    const lowerTitle = stream.title?.toLowerCase();
    if (lowerTitle && titleMatches.some((text) => lowerTitle.includes(text))) {
      removals.push(stream);
      continue;
    }
    if (stream.type !== 'audio' && stream.type !== 'subtitle') continue;

    const languageTag = stream.language
      ?.trim()
      .toLowerCase()
      .replaceAll('_', '-');
    const merged =
      stream.type === 'subtitle' && languageTag === MERGED_SUBTITLE_LANGUAGE;
    const language = resolveLanguage(languageTag);
    const preferred = language && priorities.get(language.code);
    if (
      !merged &&
      language &&
      preferred === undefined &&
      options.purge[stream.type]
    ) {
      removals.push(stream);
      continue;
    }
    const existingTitle = stream.title?.trim();
    const canonicalName = language?.name;
    const hasCanonicalTitle =
      canonicalName !== undefined &&
      stream.title?.toLowerCase() === canonicalName.toLowerCase();
    switch (options.nameStreams) {
      case 'add-missing':
        if (
          canonicalName &&
          (!existingTitle ||
            (hasCanonicalTitle && stream.title !== canonicalName))
        ) {
          titles.push([stream.index, canonicalName]);
        }
        break;
      case 'remove-canonical':
        if (hasCanonicalTitle) titles.push([stream.index, '']);
        break;
    }
    groups[stream.type].push({
      stream,
      rank: preferred ?? (merged ? preferences.length : preferences.length + 1),
      languageTag,
      titleRank: !existingTitle ? 1 : hasCanonicalTitle ? 0 : 2,
    });
  }

  const organized = new Map<number, StreamDescriptor>();
  for (const group of Object.values(groups)) {
    const sorted = group.toSorted((a, b) => a.rank - b.rank);
    // Resolve title ties within each tag's slots so other tags keep their order.
    const positionsByTag = new Map<string, number[]>();
    sorted.forEach(({ languageTag }, position) => {
      if (!languageTag) return;
      const positions = positionsByTag.get(languageTag);
      if (positions) positions.push(position);
      else positionsByTag.set(languageTag, [position]);
    });
    for (const positions of positionsByTag.values()) {
      const sameTag = positions
        .map((position) => sorted[position]!)
        .sort((a, b) => a.titleRank - b.titleRank);
      positions.forEach((position, index) => {
        sorted[position] = sameTag[index]!;
      });
    }
    group.forEach(({ stream }, index) => {
      organized.set(stream.index, sorted[index]!.stream);
    });
  }
  return {
    ordered: streams.map((stream) => organized.get(stream.index) ?? stream),
    titles,
    removals,
  };
}
