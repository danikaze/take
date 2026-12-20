import {
  Listbox,
  ListboxButton,
  ListboxOption,
  ListboxOptions,
} from '@headlessui/react';
import { clsx } from 'clsx';
import type { JSX, ReactNode } from 'react';

import { ChevronDownIcon } from '@renderer/components/ui/icons';

/**
 * One entry of a {@link Select}.
 *
 * @typeParam T - Union of the values the select can hold.
 */
export type SelectOption<T extends string = string> = {
  /** The value this option represents. */
  value: T;
  /** Human-readable text shown for this option. */
  label: string;
  /** Decorative icon displayed beside the label. */
  icon?: ReactNode;
  /** Renders the option grayed out and unselectable. */
  disabled?: boolean;
};

/**
 * Props for {@link Select}.
 *
 * @typeParam T - Union of the values the select can hold.
 */
export type SelectProps<T extends string = string> = {
  /** Currently selected value, or `null` when nothing is selected yet. */
  'value': T | null;
  /** Called with the newly selected value. */
  'onChange': (value: T) => void;
  /** The selectable entries, in display order. */
  'options': ReadonlyArray<SelectOption<T>>;
  /** Muted text shown while `value` is `null`. */
  'placeholder'?: string;
  /** Disables interaction and dims the control. */
  'disabled'?: boolean;
  /** Size preset. `md` (default) for forms, `sm` for dense toolbars. */
  'size'?: 'sm' | 'md';
  /** Shows icon-only values on the closed button when an icon is provided. */
  'compact'?: boolean;
  /** Accessible name for the closed button. */
  'aria-label'?: string;
  /** Extra classes for the closed button. */
  'className'?: string;
};

/**
 * Custom-styled select (headless-ui `Listbox`): both the closed button AND
 * the expanded options panel render with our own styles, unlike a native
 * `<select>` whose popup is unstylable.
 *
 * @param props - {@link SelectProps}.
 * @returns The rendered select control.
 * @example
 * ```tsx
 * <Select
 *   value={audioTrack}
 *   onChange={setAudioTrack}
 *   options={[
 *     { value: 'a1', label: '#1 aac · jpn 5.1' },
 *     { value: 'a2', label: '#2 ac3 · eng 2.0' },
 *   ]}
 *   placeholder="Audio track…"
 * />
 * ```
 */
export const Select = <T extends string = string>({
  value,
  onChange,
  options,
  placeholder = 'Select…',
  disabled,
  size = 'md',
  compact,
  'aria-label': ariaLabel,
  className,
}: SelectProps<T>): JSX.Element => {
  const selected = options.find((option) => option.value === value) ?? null;

  return (
    <Listbox
      // `null` keeps the Listbox CONTROLLED while nothing is selected —
      // `undefined` would flip it to uncontrolled, which React flags when a
      // select loses its value at runtime (the preview's track selects do,
      // when a file with no streams replaces one that had them).
      value={value}
      onChange={(next: T | null) => {
        if (next === null) return;
        onChange(next);
      }}
      disabled={disabled}
    >
      <ListboxButton
        aria-label={ariaLabel}
        className={clsx(
          'relative rounded-md border border-line bg-panel text-left text-ink',
          'focus:outline-none data-focus:border-accent data-hover:border-ink-soft',
          'data-disabled:cursor-not-allowed data-disabled:opacity-40',
          size === 'sm'
            ? 'py-0.5 pr-6 pl-2 text-xs'
            : 'py-1.5 pr-8 pl-2.5 text-sm',
          className
        )}
      >
        {selected?.icon ? (
          <span className="flex min-h-[1lh] min-w-0 items-center gap-1.5">
            <span className="shrink-0">{selected.icon}</span>
            <span className={compact ? 'sr-only' : 'min-w-0 truncate'}>
              {selected.label}
            </span>
          </span>
        ) : selected ? (
          <span className="block truncate">{selected.label}</span>
        ) : (
          <span className="block truncate text-ink-soft">{placeholder}</span>
        )}
        <ChevronDownIcon
          size={12}
          className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-ink-soft"
        />
      </ListboxButton>
      <ListboxOptions
        anchor="bottom start"
        className="z-50 w-max min-w-(--button-width) rounded-md border border-line bg-panel p-1 shadow-lg [--anchor-gap:4px] focus:outline-none"
      >
        {options.map((option) => (
          <ListboxOption
            key={option.value}
            value={option.value}
            disabled={option.disabled}
            className={clsx(
              'flex cursor-pointer items-center gap-1.5 rounded px-2 py-1 whitespace-nowrap text-ink',
              size === 'sm' ? 'text-xs' : 'text-sm',
              'data-focus:bg-accent-soft data-selected:font-semibold',
              'data-disabled:cursor-not-allowed data-disabled:opacity-40'
            )}
          >
            {option.icon}
            {option.label}
          </ListboxOption>
        ))}
      </ListboxOptions>
    </Listbox>
  );
};
