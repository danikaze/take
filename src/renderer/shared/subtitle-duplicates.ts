import type { SubtitleCue } from '@shared/media';

export type SubtitleTrack = {
  index: number;
  cues: readonly SubtitleCue[];
  sourceEncoding?: string;
};

// A Western export may have substituted '?' for each unrepresentable
// character. Project only the richer text, never treat '?' as a wildcard.
const westernCharacters = new Set(
  new TextDecoder('windows-1252').decode(
    Uint8Array.from({ length: 256 }, (_, i) => i)
  )
);

function matchesWesternCopy(western: string, unicode: string): boolean {
  if (!western.includes('?') || unicode.includes('�')) return false;
  const projected = Array.from(unicode, (char) =>
    westernCharacters.has(char) ? char : '?'
  ).join('');
  return western === projected;
}

/** Compare cue positions and timings exactly in either staging order. */
export function sameSubtitleTrack(a: SubtitleTrack, b: SubtitleTrack): boolean {
  if (!a.cues.length || a.cues.length !== b.cues.length) return false;
  const aWestern = a.sourceEncoding === 'windows-1252';
  const bWestern = b.sourceEncoding === 'windows-1252';
  let lossy = false;
  let hasSharedText = false;
  for (const [index, cue] of a.cues.entries()) {
    const other = b.cues[index]!;
    if (cue.start !== other.start || cue.end !== other.end) return false;
    const left = cue.text.normalize();
    const right = other.text.normalize();
    if (left !== right) {
      if (
        aWestern === bWestern ||
        !(aWestern
          ? matchesWesternCopy(left, right)
          : matchesWesternCopy(right, left))
      )
        return false;
      lossy = true;
    }
    // An entire track of replacement marks is not evidence of a match.
    if (!hasSharedText)
      hasSharedText = /[\p{L}\p{N}]/u.test(bWestern ? right : left);
  }
  return !lossy || hasSharedText;
}
