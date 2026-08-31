import { clsx } from 'clsx';
import type { FC, ReactNode } from 'react';

/** Props for {@link Kbd}. */
export type KbdProps = {
  /** Extra classes merged after the built-in ones. */
  className?: string;
  /** The key or key combo label (e.g. `←`, `Shift`, `Enter`). */
  children: ReactNode;
};

/**
 * Keycap-styled label for a keyboard key or shortcut, distinguishing it from
 * surrounding text (e.g. `Short jump (‹ ›, ←/→)` in the Playback settings).
 *
 * @param props - {@link KbdProps}.
 * @returns The rendered `<kbd>` element.
 * @example
 * ```tsx
 * <p>Press <Kbd>Shift</Kbd>+<Kbd>←</Kbd> to jump back.</p>
 * ```
 */
export const Kbd: FC<KbdProps> = ({ className, children }) => {
  return (
    <kbd
      className={clsx(
        'inline-flex px-1.5 py-px min-w-[1.5em] items-center justify-center',
        'font-medium font-mono text-[11px] text-ink-soft bg-panel',
        'rounded border border-line text-center shadow-sm',
        className
      )}
    >
      {children}
    </kbd>
  );
};
