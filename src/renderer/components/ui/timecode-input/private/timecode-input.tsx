import { useEffect, useRef, useState } from 'react';
import type { FC, KeyboardEvent } from 'react';

import { Input } from '@renderer/components/ui/input';
import { useAppConstants } from '@renderer/shared/app-constants';
import { useCaretRestore } from '@renderer/shared/caret';
import type { Milliseconds } from '@shared/types';
import { formatTimecode, parseTimecode } from '@shared/utils/format';

/** Props for {@link TimecodeInput}. */
export type TimecodeInputProps = {
  /** Current time (controlled). */
  value: Milliseconds;
  /** Called with the new time when the typed timecode parses within bounds. */
  onChange: (value: Milliseconds) => void;
  /** Earliest accepted time, inclusive (e.g. a range's start for its end). */
  min?: Milliseconds;
  /** Latest accepted time, inclusive (e.g. a range's end for its start). */
  max?: Milliseconds;
  /** Disables interaction and dims the control. */
  disabled?: boolean;
  /** Size preset. `md` (default) for forms, `sm` for dense toolbars. */
  size?: 'sm' | 'md';
  /** Extra classes merged after the built-in ones (e.g. a width). */
  className?: string;
};

/** One `hh:mm:ss.mmm` unit — what a `↑`/`↓` press steps by. */
type TimecodeUnit = 'hours' | 'minutes' | 'seconds' | 'milliseconds';

/** Milliseconds per {@link TimecodeUnit}. */
const UNIT_SIZES: Record<TimecodeUnit, Milliseconds> = {
  hours: 3_600_000,
  minutes: 60_000,
  seconds: 1_000,
  milliseconds: 1,
};

/**
 * The timecode unit the caret sits in, so `↑`/`↓` step what the user is
 * looking at. Works over whatever is typed, not just the canonical format:
 * the fraction separator (`.`/`,`) starts the milliseconds, and the colon
 * segments left of it map to seconds/minutes/hours from the RIGHT (so in
 * `4:21` the `4` is minutes). A caret exactly on a separator belongs to the
 * unit before it.
 *
 * @param text - The input's current text.
 * @param caret - The caret position within `text`.
 * @returns The unit at the caret; seconds when `text` has no separators.
 */
function unitAtCaret(text: string, caret: number): TimecodeUnit {
  const fractionStart = text.search(/[.,]/);
  if (fractionStart !== -1 && caret > fractionStart) return 'milliseconds';
  const whole = fractionStart === -1 ? text : text.slice(0, fractionStart);
  const colons = [...whole].flatMap((char, index) =>
    char === ':' ? [index] : []
  );
  const [firstColon, lastColon] = [colons.at(0), colons.at(-1)];
  if (lastColon === undefined || caret > lastColon) return 'seconds';
  if (firstColon === lastColon || caret > (firstColon ?? 0)) return 'minutes';
  return 'hours';
}

/**
 * Where the caret lands when stepping RESHAPES the text (a loose draft like
 * `4:21` re-formats to the canonical `hh:mm:ss.mmm`, so the old position is
 * meaningless): the end of `unit`'s segment, keeping repeated presses on the
 * same unit.
 *
 * @param formatted - The canonical formatted timecode.
 * @param unit - The unit that was stepped.
 * @returns The caret position within `formatted`.
 */
function caretAfterUnit(formatted: string, unit: TimecodeUnit): number {
  if (unit === 'milliseconds') return formatted.length;
  if (unit === 'seconds') return formatted.indexOf('.');
  if (unit === 'minutes') return formatted.lastIndexOf(':');
  return formatted.indexOf(':');
}

/**
 * The stepping multiplier of an arrow-key press — `NumberInput`'s scheme:
 * `⇧` steps coarse (×10), `⌥`/`Alt` fine (×0.1), `⌘`/`Ctrl` ×100
 * (Chrome's number-input scheme), unmodified ×1.
 *
 * @param event - The arrow-key event.
 * @returns The multiplier for this press.
 */
function stepFactor(
  event: KeyboardEvent<HTMLInputElement>,
  isMac: boolean
): number {
  if (isMac ? event.metaKey : event.ctrlKey) return 100;
  if (event.shiftKey) return 10;
  if (event.altKey) return 0.1;
  return 1;
}

/**
 * Parses input text as a timecode within the given bounds.
 *
 * @param text - The raw input text.
 * @param min - Earliest accepted time, inclusive.
 * @param max - Latest accepted time, inclusive.
 * @returns The parsed time, or `undefined` when the text isn't one.
 */
function parseBoundedTimecode(
  text: string,
  min?: Milliseconds,
  max?: Milliseconds
): Milliseconds | undefined {
  const parsed = parseTimecode(text);
  if (parsed === undefined) return undefined;
  if (min !== undefined && parsed < min) return undefined;
  if (max !== undefined && parsed > max) return undefined;
  return parsed;
}

/**
 * Controlled `hh:mm:ss.mmm` timecode input — `NumberInput`'s draft pattern
 * over `parseTimecode`: every keystroke that parses within `min`/`max`
 * (lenient shapes like `4:21` or `21,3` included) commits through `onChange`
 * immediately; anything else keeps the last committed value and marks the
 * input invalid until corrected. A `value` change from outside (another
 * control writing the same state) replaces the draft. `↑`/`↓` step the unit
 * UNDER THE CARET — milliseconds after the `.`, then seconds/minutes/hours
 * right to left — `⇧` coarse (×10), `⌥` fine (×0.1, never below 1 ms),
 * `⌘`/`Ctrl` ×100, clamped into the bounds. The caret does not move: the
 * padded format keeps every character in place across steps (a re-shaped
 * loose draft lands it at the stepped unit's end).
 *
 * @param props - {@link TimecodeInputProps}.
 * @returns The rendered input.
 * @example
 * ```tsx
 * <TimecodeInput value={start} onChange={setStart} max={end} />
 * ```
 */
export const TimecodeInput: FC<TimecodeInputProps> = ({
  value,
  onChange,
  min,
  max,
  disabled,
  size,
  className,
}) => {
  const { isMac } = useAppConstants();
  const [text, setText] = useState(() => formatTimecode(value));
  // The last value this input committed (or was seeded with): a `value`
  // prop that differs must come from outside, so it replaces the draft.
  const lastCommitted = useRef(value);
  const restoreCaret = useCaretRestore();

  useEffect(() => {
    if (value === lastCommitted.current) return;
    lastCommitted.current = value;
    setText(formatTimecode(value));
  }, [value]);

  /** Tracks the raw text and commits it once it parses within bounds. */
  const handleChange = (next: string): void => {
    setText(next);
    const parsed = parseBoundedTimecode(next, min, max);
    if (parsed === undefined) return;
    lastCommitted.current = parsed;
    onChange(parsed);
  };

  /** Steps and commits on `↑`/`↓` (an unparsable draft steps from `value`). */
  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    const input = event.currentTarget;
    const caret = input.selectionStart ?? text.length;
    const unit = unitAtCaret(text, caret);
    const current = parseTimecode(text) ?? value;
    const direction = event.key === 'ArrowUp' ? 1 : -1;
    const delta = Math.max(
      1,
      Math.round(UNIT_SIZES[unit] * stepFactor(event, isMac))
    );
    const next = Math.min(
      max ?? Infinity,
      Math.max(min ?? 0, current + direction * delta)
    );
    const formatted = formatTimecode(next);
    setText(formatted);
    lastCommitted.current = next;
    onChange(next);
    // The padded format is fixed-width, so stepping normally keeps every
    // character in place and the caret can stay EXACTLY put; only a
    // re-shaped loose draft loses the position and lands on its unit's end.
    restoreCaret(
      input,
      formatted.length === text.length ? caret : caretAfterUnit(formatted, unit)
    );
  };

  return (
    <Input
      size={size}
      mono
      className={className}
      disabled={disabled}
      value={text}
      onChange={handleChange}
      onKeyDown={handleKeyDown}
      invalid={parseBoundedTimecode(text, min, max) === undefined}
    />
  );
};
