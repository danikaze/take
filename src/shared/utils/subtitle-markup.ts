/**
 * The inline markup subtitle text carries — SRT's `<i>`/`<b>`/`<u>`/
 * `<font color>` tags, which ffmpeg also emits when converting a styled ASS
 * track to SRT, plus the `{\…}` override blocks ASS leaves behind. The app
 * keeps cue text RAW (the editor's textarea shows and edits the tags) and
 * formats it only where it is DISPLAYED — the timeline blocks, the cue
 * table, the preview overlay — through {@link parseSubtitleMarkup} (owner
 * decision, roadmap 5.6's cue reads).
 */

/** One stretch of cue text with uniform styling (see {@link parseSubtitleMarkup}). */
export type SubtitleTextRun = {
  /** The text, tags removed. */
  text: string;
  /** Inside an `<i>`. */
  italic?: boolean;
  /** Inside a `<b>`. */
  bold?: boolean;
  /** Inside a `<u>`. */
  underline?: boolean;
  /** Inside a `<font color="…">`: the color as written (`#ffcc00`, `yellow`). */
  color?: string;
};

/** Every recognized tag, or an ASS override block — one match per token. */
const MARKUP_TOKEN = /<\s*(\/?)\s*([a-zA-Z][\w.-]*)\b([^>]*)>|\{\\[^}]*\}/g;

/** The `color` attribute of a `<font>` tag, quoted or bare. */
const FONT_COLOR = /\bcolor\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i;

/**
 * Splits cue text into styled runs: the text between tags, each run
 * carrying the styles open at that point. `<i>`, `<b>` and `<u>` nest and
 * count (two opens need two closes); `<font color>` colors until its
 * `</font>`; any other tag and any `{\…}` block is dropped without effect.
 * Line breaks stay inside the runs' text.
 *
 * @param text - A cue's raw text.
 * @returns The runs, in order; empty runs are omitted.
 * @example
 * ```ts
 * parseSubtitleMarkup('Run <i>now</i>!');
 * // [{ text: 'Run ' }, { text: 'now', italic: true }, { text: '!' }]
 * ```
 */
export function parseSubtitleMarkup(text: string): SubtitleTextRun[] {
  const runs: SubtitleTextRun[] = [];
  let italic = 0;
  let bold = 0;
  let underline = 0;
  const colors: string[] = [];
  let last = 0;

  const push = (chunk: string): void => {
    if (chunk === '') return;
    const color = colors.at(-1);
    runs.push({
      text: chunk,
      ...(italic > 0 && { italic: true }),
      ...(bold > 0 && { bold: true }),
      ...(underline > 0 && { underline: true }),
      ...(color !== undefined && color !== '' && { color }),
    });
  };

  for (const match of text.matchAll(MARKUP_TOKEN)) {
    push(text.slice(last, match.index));
    last = match.index + match[0].length;
    const closing = match[1] === '/';
    const name = match[2]?.toLowerCase();
    switch (name) {
      case 'i':
        italic = Math.max(0, italic + (closing ? -1 : 1));
        break;
      case 'b':
        bold = Math.max(0, bold + (closing ? -1 : 1));
        break;
      case 'u':
        underline = Math.max(0, underline + (closing ? -1 : 1));
        break;
      case 'font': {
        if (closing) {
          colors.pop();
          break;
        }
        const color = FONT_COLOR.exec(match[3] ?? '');
        colors.push(
          color?.[1] ?? color?.[2] ?? color?.[3] ?? colors.at(-1) ?? ''
        );
        break;
      }
      default:
        // Unknown tag or an ASS override block: dropped, no style change.
        break;
    }
  }
  push(text.slice(last));
  return runs;
}

/**
 * Cue text with every tag and override block removed — what search
 * matches against, so typing `i` never matches every `<i>`.
 *
 * @param text - A cue's raw text.
 * @returns The plain text.
 */
export function stripSubtitleMarkup(text: string): string {
  return parseSubtitleMarkup(text)
    .map((run) => run.text)
    .join('');
}
