import { clsx } from 'clsx';
import type { FC, ReactNode } from 'react';

/** Props for {@link EmptyState}. */
export type EmptyStateProps = {
  /** Decorative icon rendered above the title. */
  icon?: ReactNode;
  /** Short headline stating what is empty or what to do. */
  title: ReactNode;
  /** Longer guidance text under the title. */
  description?: ReactNode;
  /** Extra classes for the outer container. */
  className?: string;
  /** Optional actions rendered below the description. */
  children?: ReactNode;
};

/**
 * Guidance block for empty screens (no file loaded, no jobs yet, …), drawn
 * as a dashed drop-zone-style container.
 *
 * @param props - {@link EmptyStateProps}.
 * @returns The rendered empty-state block.
 */
export const EmptyState: FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  className,
  children,
}) => {
  return (
    <div
      className={clsx(
        'flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-line p-8 text-center',
        className
      )}
    >
      {icon !== undefined && <div className="text-ink-soft">{icon}</div>}
      <b className="text-ink">{title}</b>
      {description !== undefined && (
        <p className="max-w-sm text-sm text-ink-soft">{description}</p>
      )}
      {children !== undefined && (
        <div className="mt-2 flex items-center gap-2">{children}</div>
      )}
    </div>
  );
};
