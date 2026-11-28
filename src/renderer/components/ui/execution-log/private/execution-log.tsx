import { clsx } from 'clsx';
import type { FC } from 'react';

/** Props for {@link ExecutionLog}. */
export type ExecutionLogProps = {
  /** Summary label of the collapsed log. Defaults to `ffmpeg log`. */
  label?: string;
  /** Renders the log expanded on first mount. */
  defaultOpen?: boolean;
  /** Extra classes for the wrapping `<details>` element. */
  className?: string;
  /** Raw log output, displayed verbatim in a scrollable monospace block. */
  children: string;
};

/**
 * Collapsible raw-output viewer for job logs (ffmpeg stderr).
 *
 * @param props - {@link ExecutionLogProps}.
 * @returns The rendered collapsible log block.
 */
export const ExecutionLog: FC<ExecutionLogProps> = ({
  label = 'ffmpeg log',
  defaultOpen,
  className,
  children,
}) => {
  return (
    <details open={defaultOpen} className={clsx('text-xs', className)}>
      <summary className="cursor-pointer text-ink-soft select-none hover:text-ink">
        {label}
      </summary>
      <pre className="mt-1.5 max-h-48 overflow-auto rounded-md border border-line-soft bg-app p-2 font-mono text-[11px] text-ink select-text">
        {children}
      </pre>
    </details>
  );
};
