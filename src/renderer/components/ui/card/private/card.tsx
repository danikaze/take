import { clsx } from 'clsx';
import type { FC, ReactNode } from 'react';

/** Props for {@link Card}. */
export type CardProps = {
  /** Small uppercase heading in the header. */
  title?: ReactNode;
  /** Controls immediately after the heading. */
  titleActions?: ReactNode;
  /** Muted text next to the title (truncates when narrow). */
  subtitle?: ReactNode;
  /** Header controls, right-aligned. */
  actions?: ReactNode;
  /** Lets header controls wrap when the heading and subtitle need more room. */
  wrapHeader?: boolean;
  /** Layout classes for the header controls. Defaults to their intrinsic width. */
  actionsClassName?: string;
  /** Remove body padding (for lists/tables that manage their own). */
  flush?: boolean;
  /** Extra classes for the outer container. */
  className?: string;
  /** The card body. */
  children: ReactNode;
};

/**
 * The base container for panels, job cards, and settings groups. Renders a
 * header row only when `title`, `subtitle`, or `actions` is provided. The
 * body is a vertical flex column filling the card below the header, so a
 * height-constrained card can pin a footer strip (`flex-none`) and give the
 * rest to a scrolling list (`min-h-0 flex-1 overflow-auto`).
 *
 * @param props - {@link CardProps}.
 * @returns The rendered card section.
 * @example
 * ```tsx
 * <Card title="Streams" actions={<Button size="sm">+ Add</Button>} flush>
 *   <StreamList … />
 * </Card>
 * ```
 */
export const Card: FC<CardProps> = ({
  title,
  titleActions,
  subtitle,
  actions,
  wrapHeader,
  actionsClassName = 'flex-none',
  flush,
  className,
  children,
}) => {
  const hasHeader =
    title !== undefined ||
    titleActions !== undefined ||
    subtitle !== undefined ||
    actions !== undefined;

  return (
    <section
      className={clsx(
        'flex min-h-0 min-w-0 flex-col overflow-hidden rounded-lg border border-line bg-panel',
        className
      )}
    >
      {hasHeader && (
        <header
          className={clsx(
            'flex flex-none items-center gap-2 border-b border-line-soft px-3 py-2',
            wrapHeader && 'flex-wrap'
          )}
        >
          {title !== undefined && (
            <h3 className="text-xs font-semibold tracking-wider whitespace-nowrap text-ink uppercase">
              {title}
            </h3>
          )}
          {titleActions}
          {subtitle !== undefined && (
            <span className="min-w-0 truncate text-xs text-ink-soft">
              {subtitle}
            </span>
          )}
          {actions !== undefined && (
            <div
              className={clsx(
                'ml-auto flex items-center gap-1.5',
                actionsClassName
              )}
            >
              {actions}
            </div>
          )}
        </header>
      )}
      <div className={clsx('flex min-h-0 flex-1 flex-col', !flush && 'p-3')}>
        {children}
      </div>
    </section>
  );
};
