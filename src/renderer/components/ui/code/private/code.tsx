import { clsx } from 'clsx';
import type { FC } from 'react';

/** Props for {@link Code}. */
export type CodeProps = {
  /** Renders as a block (scrollable, for full commands) instead of inline. */
  block?: boolean;
  /** Block mode only: wrap long lines instead of scrolling horizontally. */
  wrap?: boolean;
  /** Extra classes merged after the built-in ones. */
  className?: string;
  /** The code text to display, verbatim. */
  children: string;
};

/**
 * Monospace snippet — inline by default, block for ffmpeg commands.
 *
 * @param props - {@link CodeProps}.
 * @returns The rendered `<code>` (inline) or `<pre><code>` (block) element.
 * @example
 * ```tsx
 * <Code block>{job.command}</Code>
 * ```
 */
export const Code: FC<CodeProps> = ({ block, wrap, className, children }) => {
  if (!block) {
    return (
      <code
        className={clsx(
          'rounded border border-line-soft bg-app px-1 py-px font-mono text-[11px] text-ink',
          className
        )}
      >
        {children}
      </code>
    );
  }

  return (
    <pre
      className={clsx(
        'overflow-x-auto rounded-md border border-line-soft bg-app px-2.5 py-1.5',
        wrap ? 'whitespace-pre-wrap' : 'whitespace-pre',
        className
      )}
    >
      <code className="font-mono text-[11px] text-ink">{children}</code>
    </pre>
  );
};
