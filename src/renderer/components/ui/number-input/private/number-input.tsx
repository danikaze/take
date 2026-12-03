import { useEffect, useRef, useState } from 'react';
import type { FC, KeyboardEvent } from 'react';

import { Input } from '@renderer/components/ui/input';
import { useAppConstants } from '@renderer/shared/app-constants';
import { useCaretRestore } from '@renderer/shared/caret';

/** Props for {@link NumberInput}. */
export type NumberInputProps = {
  /** Current value (controlled). */
  value: number;
  /** Called with the new valid value when the edit commits. */
  onChange: (value: number) => void;
  /** Commits valid drafts on blur or Enter instead of on each keystroke. */
  commitOnBlur?: boolean;
  /** Smallest accepted value, inclusive. Unbounded when omitted. */
  min?: number;
  /** Largest accepted value, inclusive. Unbounded when omitted. */
  max?: number;
  /**
   * Accepted granularity (positive): the value must sit a whole number of
   * `step`s away from `min` (or from `0` when `min` is omitted), like the
   * native `step` attribute. Any number when omitted.
   */
  step?: number;
  /** Muted hint shown while the input is empty. */
  placeholder?: string;
  /** Disables interaction and dims the control. */
  disabled?: boolean;
  /** Size preset. `md` (default) for forms, `sm` for dense toolbars. */
  size?: 'sm' | 'md';
  /** Extra classes merged after the built-in ones (e.g. a width). */
  className?: string;
};

/** The validation bounds of a {@link NumberInput}. */
type NumberBounds = Pick<NumberInputProps, 'min' | 'max' | 'step'>;

/** Tolerance absorbing floating-point noise in the `step` check. */
const STEP_TOLERANCE = 1e-9;

/**
 * Whether `value` sits a whole number of `step`s away from `base`, within
 * {@link STEP_TOLERANCE} (so `0.3` IS on a `0.1` grid despite float noise).
 *
 * @param value - The number to check.
 * @param base - Where the step grid starts.
 * @param step - The grid's spacing (positive).
 * @returns `true` when `value` lies on the grid.
 */
function isOnStep(value: number, base: number, step: number): boolean {
  const remainder = Math.abs(value - base) % step;
  return remainder < STEP_TOLERANCE || step - remainder < STEP_TOLERANCE;
}

/**
 * The stepping multiplier of an arrow-key press: `⇧` steps coarse (×10),
 * `⌥`/`Alt` fine (×0.1), `⌘`/`Ctrl` ×100 (Chrome's number-input scheme),
 * unmodified ×1.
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
 * The value one `↑`/`↓` press away from `current`, honoring the bounds.
 * Without a declared `step`, the movement is `factor` itself (±1, ⇧ ±10,
 * ⌥ ±0.1, ⌘/Ctrl ±100). With one, the `step` grid stays the law so the
 * result is always valid: movements are whole grid units (⇧ = 10 units,
 * ⌘/Ctrl = 100; a fine factor still moves one full unit), and an off-grid
 * draft first snaps to the grid in the pressed direction — like the native
 * input's stepping.
 *
 * @param current - The value stepped from.
 * @param direction - `1` for `↑`, `-1` for `↓`.
 * @param factor - The press's multiplier (see {@link stepFactor}).
 * @param bounds - The accepted range and granularity.
 * @returns The stepped value, clamped into the bounds.
 */
function stepFrom(
  current: number,
  direction: 1 | -1,
  factor: number,
  { min, max, step }: NumberBounds
): number {
  let next: number;
  if (step === undefined) {
    next = Number((current + direction * factor).toPrecision(12));
  } else {
    const base = min ?? 0;
    const delta = (current - base) / step;
    const rounded = Math.round(delta);
    const onGrid = Math.abs(delta - rounded) < STEP_TOLERANCE;
    const units = Math.max(1, Math.round(factor));
    // Snapping an off-grid draft onto the grid counts as the first unit.
    const startDelta = onGrid
      ? rounded
      : direction > 0
        ? Math.ceil(delta)
        : Math.floor(delta);
    const nextDelta = startDelta + direction * (onGrid ? units : units - 1);
    next = Number((base + nextDelta * step).toPrecision(12));
  }

  if (min !== undefined && next < min) {
    return min;
  }
  if (max === undefined || next <= max) {
    return next;
  }
  if (step === undefined) {
    return max;
  }
  const base = min ?? 0;
  const gridUnitsBelowMax = Math.floor((max - base) / step + STEP_TOLERANCE);
  return Number((base + gridUnitsBelowMax * step).toPrecision(12));
}

/**
 * Parses input text as a number within the given bounds.
 *
 * @param text - The raw input text.
 * @param bounds - The accepted range and granularity.
 * @returns The parsed number, or `undefined` when the text isn't one.
 */
function parseBoundedNumber(
  text: string,
  { min, max, step }: NumberBounds
): number | undefined {
  const trimmed = text.trim();
  if (trimmed === '') return undefined;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return undefined;
  if (min !== undefined && parsed < min) return undefined;
  if (max !== undefined && parsed > max) return undefined;
  if (step !== undefined && !isOnStep(parsed, min ?? 0, step)) {
    return undefined;
  }
  return parsed;
}

/**
 * Controlled numeric text input with declarative validation. The user edits
 * a text draft: every keystroke that parses to a number within `min`/`max`/
 * `step` is committed through `onChange` immediately by default. With
 * `commitOnBlur`, Enter or leaving the field commits the draft. Invalid text keeps
 * the last committed value and marks the input invalid until corrected. A
 * `value` change from outside (another control writing the same state)
 * replaces the draft. `↑`/`↓` step the value like the native number input —
 * `⇧` coarse (×10), `⌥` fine (×0.1), `⌘`/`Ctrl` ×100 (see
 * {@link stepFrom}) — always landing on a valid value, with the caret kept
 * on its digit place (its distance from the right edge) instead of being
 * kicked to the end.
 *
 * @param props - {@link NumberInputProps}.
 * @returns The rendered input.
 * @example
 * ```tsx
 * <NumberInput value={jump} onChange={setJump} min={1} step={1} />
 * ```
 */
export const NumberInput: FC<NumberInputProps> = ({
  value,
  onChange,
  commitOnBlur,
  min,
  max,
  step,
  placeholder,
  disabled,
  size,
  className,
}) => {
  const { isMac } = useAppConstants();
  const [text, setText] = useState(() => String(value));
  // The last value this input committed (or was seeded with): a `value`
  // prop that differs must come from outside, so it replaces the draft.
  const lastCommitted = useRef(value);
  const restoreCaret = useCaretRestore();

  useEffect(() => {
    if (value === lastCommitted.current) return;
    lastCommitted.current = value;
    setText(String(value));
  }, [value]);

  const bounds: NumberBounds = { min, max, step };

  const commit = (next: number | undefined): void => {
    if (next === undefined || (commitOnBlur && next === lastCommitted.current))
      return;
    lastCommitted.current = next;
    onChange(next);
  };

  const updateDraft = (next: string): void => {
    setText(next);
    if (!commitOnBlur) {
      commit(parseBoundedNumber(next, bounds));
    }
  };

  /** Steps on `↑`/`↓` (an unparsable draft steps from `value`). */
  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (commitOnBlur && event.key === 'Enter') {
      commit(parseBoundedNumber(text, bounds));
      return;
    }
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    const input = event.currentTarget;
    const typed = Number(text.trim());
    const current =
      text.trim() !== '' && Number.isFinite(typed) ? typed : value;
    const direction = event.key === 'ArrowUp' ? 1 : -1;
    const next = stepFrom(current, direction, stepFactor(event, isMac), bounds);
    const nextText = String(next);
    setText(nextText);
    if (!commitOnBlur) {
      commit(next);
    }
    // Keep the caret's distance from the RIGHT edge: a step changes digits
    // on the left ("9.5" → "19.5"), so this keeps it on the same decimal
    // place — and exactly in place when the text length doesn't change.
    const caret = input.selectionStart ?? text.length;
    const fromRight = text.length - caret;
    restoreCaret(
      input,
      Math.min(nextText.length, Math.max(0, nextText.length - fromRight))
    );
  };

  return (
    <Input
      size={size}
      className={className}
      placeholder={placeholder}
      disabled={disabled}
      value={text}
      onChange={updateDraft}
      onKeyDown={handleKeyDown}
      onBlur={
        commitOnBlur
          ? () => commit(parseBoundedNumber(text, bounds))
          : undefined
      }
      invalid={parseBoundedNumber(text, bounds) === undefined}
    />
  );
};
