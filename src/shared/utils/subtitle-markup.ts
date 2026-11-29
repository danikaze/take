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
  /** Inside an `<s>` or a strikeout override. */
  strikeout?: boolean;
  /** Foreground color as a CSS color. */
  color?: string;
  /** Font face and size from a font tag or ASS override. */
  fontFamily?: string;
  fontSize?: number;
};

/** Every recognized tag, or an ASS override block — one match per token. */
const MARKUP_TOKEN = /<\s*(\/?)\s*([a-zA-Z][\w.-]*)\b([^>]*)>|\{\\[^}]*\}/g;

type FontStyle = Pick<SubtitleTextRun, 'color' | 'fontFamily' | 'fontSize'>;
type TextStyle = Omit<SubtitleTextRun, 'text'>;

const FONT_ATTRIBUTE =
  /\b(color|face|size)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;

/** Reads the formatting ffmpeg emits for ASS fonts in SRT cues. */
function readFontTag(attributes: string, parent?: FontStyle): FontStyle {
  const font = { ...parent };
  for (const [, name, quoted, singleQuoted, bare] of attributes.matchAll(
    FONT_ATTRIBUTE
  )) {
    const value = quoted ?? singleQuoted ?? bare;
    switch (name?.toLowerCase()) {
      case 'color':
        font.color = value;
        break;
      case 'face':
        font.fontFamily = value;
        break;
      case 'size': {
        const size = Number(value);
        if (Number.isFinite(size) && size > 0) font.fontSize = size;
        break;
      }
    }
  }
  return font;
}

/** Applies inline ASS styling in order. ASS primary colors are stored as BGR. */
function applyAssStyle(token: string, style: TextStyle): TextStyle {
  for (const [, tag, value = ''] of token
    .slice(1, -1)
    .matchAll(/\([^)]*\)|\\(1c|fn|fs|[biuscr])([^\\()]*)(?!\()/g)) {
    const argument = value.trim();
    switch (tag) {
      case 'b':
      case 'i':
      case 'u':
      case 's': {
        if (!/^[01]$/.test(argument)) break;
        const property = {
          b: 'bold',
          i: 'italic',
          u: 'underline',
          s: 'strikeout',
        }[tag] as 'bold' | 'italic' | 'underline' | 'strikeout';
        style[property] = argument === '1';
        break;
      }
      case 'c':
      case '1c': {
        if (!argument) {
          delete style.color;
          break;
        }
        const hex = /^&H([0-9a-f]{1,6})&?$/i.exec(argument)?.[1];
        if (hex) {
          const bgr = hex.padStart(6, '0');
          style.color = `#${bgr.slice(4)}${bgr.slice(2, 4)}${bgr.slice(0, 2)}`;
        }
        break;
      }
      case 'fn':
        style.fontFamily = argument || undefined;
        break;
      case 'fs': {
        const size = Number(argument);
        if (/^\d+(?:\.\d+)?$/.test(argument) && Number.isFinite(size)) {
          style.fontSize = size || undefined;
        }
        break;
      }
      case 'r':
        style = {};
        break;
    }
  }
  return style;
}

/** ASS alignment overrides use numeric-keypad positions. */
export type SubtitleAlignment = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

/** Reads the first valid ASS alignment override, defaulting to bottom center. */
export function subtitleAlignment(text: string): SubtitleAlignment {
  for (const [token, , htmlTag] of text.matchAll(MARKUP_TOKEN)) {
    if (htmlTag) continue;
    // Skip parenthesized arguments, including tags inside transforms.
    for (const [, alignment] of token.matchAll(
      /\([^)]*\)|\\an([1-9])(?!\d)/g
    )) {
      if (alignment) return Number(alignment) as SubtitleAlignment;
    }
  }
  return 2;
}

/**
 * Splits cue text into styled runs: the text between tags, each run
 * carrying the styles open at that point. `<i>`, `<b>` and `<u>` nest and
 * count (two opens need two closes). Font attributes and ASS overrides
 * apply inline. Unrecognized tags are dropped.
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
  let strikeout = 0;
  const fonts: FontStyle[] = [];
  let assStyle: TextStyle = {};
  let last = 0;

  const push = (chunk: string): void => {
    if (chunk === '') return;
    const font = fonts.at(-1);
    const color = assStyle.color ?? font?.color;
    const fontFamily = assStyle.fontFamily ?? font?.fontFamily;
    const fontSize = assStyle.fontSize ?? font?.fontSize;
    runs.push({
      text: chunk,
      ...((assStyle.italic ?? italic > 0) && { italic: true }),
      ...((assStyle.bold ?? bold > 0) && { bold: true }),
      ...((assStyle.underline ?? underline > 0) && { underline: true }),
      ...((assStyle.strikeout ?? strikeout > 0) && { strikeout: true }),
      ...(color && { color }),
      ...(fontFamily && { fontFamily }),
      ...(fontSize !== undefined && { fontSize }),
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
      case 's':
        strikeout = Math.max(0, strikeout + (closing ? -1 : 1));
        break;
      case 'font': {
        if (closing) {
          fonts.pop();
          break;
        }
        fonts.push(readFontTag(match[3] ?? '', fonts.at(-1)));
        break;
      }
      default:
        if (!name) assStyle = applyAssStyle(match[0], assStyle);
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
