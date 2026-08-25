import { clsx } from 'clsx';
import type { FC, ReactNode } from 'react';

/**
 * Color scheme of a {@link Tag}: stream types (`video`, `audio`, `subtitle`,
 * `attachment`), job statuses (`pending`, `queued`, `running`, `done`,
 * `failed`), or `neutral` for generic flags (default/forced/read-only).
 */
export type TagVariant =
  | 'video'
  | 'audio'
  | 'subtitle'
  | 'attachment'
  | 'neutral'
  | 'pending'
  | 'queued'
  | 'running'
  | 'done'
  | 'failed';

/** Props for {@link Tag}. */
export type TagProps = {
  /** Color scheme. Defaults to `neutral`. */
  variant?: TagVariant;
  /** Extra classes merged after the built-in ones. */
  className?: string;
  /** The tag text (kept short — a word or two). */
  children: ReactNode;
};

const VARIANT_CLASSES: Record<TagVariant, string> = {
  video: 'bg-accent-soft text-ink',
  audio: 'bg-ok-soft text-ink',
  subtitle: 'bg-warn-soft text-ink',
  attachment: 'bg-line-soft text-ink-soft',
  neutral: 'bg-line-soft text-ink-soft',
  pending: 'bg-warn-soft text-ink',
  queued: 'bg-line-soft text-ink-soft',
  running: 'bg-accent-soft text-ink',
  done: 'bg-ok-soft text-ink',
  failed: 'bg-danger-soft text-danger',
};

/**
 * Colored label for stream types, job statuses, and flags.
 *
 * @param props - {@link TagProps}.
 * @returns The rendered tag element.
 */
export const Tag: FC<TagProps> = ({
  variant = 'neutral',
  className,
  children,
}) => {
  return (
    <span
      className={clsx(
        'inline-flex items-center rounded px-1.5 py-px text-[11px] whitespace-nowrap',
        VARIANT_CLASSES[variant],
        className
      )}
    >
      {children}
    </span>
  );
};
