import { Textarea as HeadlessTextarea } from '@headlessui/react';
import { clsx } from 'clsx';
import type { FC, Ref } from 'react';

/** Props for {@link Textarea}. */
export type TextareaProps = {
  ref?: Ref<HTMLTextAreaElement>;
  /** Current text (controlled). */
  value: string;
  /** Called with the new text on every keystroke. */
  onChange: (value: string) => void;
  /** Muted hint shown while the textarea is empty. */
  placeholder?: string;
  /** Visible text rows. Defaults to `3`. */
  rows?: number;
  /** Disables interaction and dims the control. */
  disabled?: boolean;
  /** Extra classes merged after the built-in ones. */
  className?: string;
};

/**
 * Multi-line controlled text input (headless-ui `Textarea`), styled to the
 * design tokens. Resizing is disabled — size it with `rows`/`className`.
 *
 * @param props - {@link TextareaProps}.
 * @returns The rendered textarea element.
 */
export const Textarea: FC<TextareaProps> = ({
  ref,
  value,
  onChange,
  placeholder,
  rows = 3,
  disabled,
  className,
}) => {
  return (
    <HeadlessTextarea
      ref={ref}
      value={value}
      placeholder={placeholder}
      rows={rows}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value)}
      className={clsx(
        'resize-none rounded-md border border-line bg-app px-2.5 py-1.5 text-sm text-ink placeholder:text-ink-soft/70',
        'focus:outline-none data-focus:border-accent',
        'data-disabled:cursor-not-allowed data-disabled:opacity-40',
        className
      )}
    />
  );
};
