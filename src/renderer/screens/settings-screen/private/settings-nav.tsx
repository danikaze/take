import { clsx } from 'clsx';
import type { JSX } from 'react';

/**
 * One entry of the {@link SettingsNav} index.
 *
 * @typeParam T - Union of the section ids.
 */
export type SettingsNavSection<T extends string> = {
  /** Stable id of the section this entry points to. */
  id: T;
  /** Text shown on the index button. */
  label: string;
};

/**
 * Props for {@link SettingsNav}.
 *
 * @typeParam T - Union of the section ids.
 */
export type SettingsNavProps<T extends string> = {
  /** The index entries, in the body's section order. */
  sections: ReadonlyArray<SettingsNavSection<T>>;
  /**
   * The section currently scrolled into view (scroll-spy), or `null` when
   * the body doesn't scroll — every section is visible, so no entry is
   * highlighted and the index is purely shortcuts.
   */
  activeId: T | null;
  /** Called with the section id when an entry is clicked. */
  onSelect: (id: T) => void;
};

/**
 * The Settings screen's section index (the wireframe's fixed left column):
 * one shortcut button per settings group. The entry whose section is in view
 * carries an accent bar matching the accent border on its section heading. The parent owns the section refs, the scrolling, and the
 * scroll-spy that drives `activeId`.
 *
 * @param props - {@link SettingsNavProps}.
 * @returns The rendered index.
 */
export const SettingsNav = <T extends string>({
  sections,
  activeId,
  onSelect,
}: SettingsNavProps<T>): JSX.Element => {
  return (
    <nav
      aria-label="Settings sections"
      className="flex min-h-0 flex-col gap-0.5 overflow-y-auto overscroll-contain"
    >
      {sections.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          aria-current={id === activeId ? 'true' : undefined}
          onClick={() => onSelect(id)}
          className={clsx(
            'shrink-0 border-l-2 px-2.5 py-1.5 text-left text-sm',
            id === activeId
              ? 'border-accent text-ink'
              : 'border-transparent text-ink-soft hover:text-ink'
          )}
        >
          {label}
        </button>
      ))}
    </nav>
  );
};
