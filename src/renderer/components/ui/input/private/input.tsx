import { Input as HeadlessInput } from '@headlessui/react';
import { clsx } from 'clsx';
import type { FC, FocusEventHandler, KeyboardEventHandler, Ref } from 'react';

/** Props for {@link Input}. */
export type InputProps = {
  ref?: Ref<HTMLInputElement>;
  /** Current text (controlled). */
  value: string;
  /** Called with the new text on every keystroke. */
  onChange: (value: string) => void;
  /** Key handler forwarded to the native input (e.g. ↑/↓ stepping). */
  onKeyDown?: KeyboardEventHandler<HTMLInputElement>;
  /** Called when the input loses focus. */
  onBlur?: FocusEventHandler<HTMLInputElement>;
  /** Muted hint shown while the input is empty. */
  placeholder?: string;
  /** Maximum length of the field, in UTF-16 code units. */
  maxLength?: number;
  /** Native input type. Defaults to `text`. */
  type?: 'text' | 'search' | 'password';
  /** Disables interaction and dims the control. */
  disabled?: boolean;
  /** Focuses the field when its dialog opens. */
  autoFocus?: boolean;
  /** Marks invalid content (red border), e.g. an unparseable timecode. */
  invalid?: boolean;
  /** Monospace text, for timecodes/paths/patterns. */
  mono?: boolean;
  /** Size preset. `md` (default) for forms, `sm` for dense toolbars. */
  size?: 'sm' | 'md';
  /** Extra classes merged after the built-in ones. */
  className?: string;
};

/**
 * Single-line controlled text input (headless-ui `Input`), styled to the
 * design tokens.
 *
 * @param props - {@link InputProps}.
 * @returns The rendered input element.
 */
export const Input: FC<InputProps> = ({
  ref,
  value,
  onChange,
  onKeyDown,
  onBlur,
  placeholder,
  maxLength,
  type = 'text',
  disabled,
  autoFocus,
  invalid,
  mono,
  size = 'md',
  className,
}) => {
  return (
    <HeadlessInput
      ref={ref}
      type={type}
      value={value}
      placeholder={placeholder}
      maxLength={maxLength}
      disabled={disabled}
      autoFocus={autoFocus}
      invalid={invalid}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={onKeyDown}
      onBlur={onBlur}
      className={clsx(
        'rounded-md border border-line bg-app text-ink placeholder:text-ink-soft/70',
        'focus:outline-none data-focus:border-accent',
        'data-disabled:cursor-not-allowed data-disabled:opacity-40',
        'data-invalid:border-danger',
        size === 'sm' ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-1.5 text-sm',
        mono && 'font-mono',
        className
      )}
    />
  );
};
