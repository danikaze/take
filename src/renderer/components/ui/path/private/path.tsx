import { clsx } from 'clsx';
import { useEffect, useState } from 'react';
import type { FC } from 'react';

import { Button } from '@renderer/components/ui/button';
import { Code } from '@renderer/components/ui/code';
import { CopyIcon, ShowInFolderIcon } from '@renderer/components/ui/icons';
import { Tooltip } from '@renderer/components/ui/tooltip';

/** Props for {@link Path}. */
export type PathProps = {
  /** Full file or folder path, shown on hover. */
  path: string;
  /** Optional shorter display text, such as the filename. */
  label?: string;
  /** Resolves the absolute path to copy when the displayed path uses an alias. */
  resolvePath?: () => Promise<string>;
  /** Opens the directory represented by the path or containing the file. */
  onOpenFolder?: () => void;
  /** Side of the icon buttons where their tooltips open. Defaults to top. */
  tooltipSide?: 'top' | 'bottom';
  /** Extra layout classes for the path. */
  className?: string;
};

/**
 * A single-line path with middle truncation and actions for its full value.
 *
 * @param props - {@link PathProps}.
 * @returns The rendered path.
 */
export const Path: FC<PathProps> = ({
  path,
  label,
  resolvePath,
  onOpenFolder,
  tooltipSide,
  className,
}) => {
  const text = (label ?? path).replaceAll(/[\r\n\t]/g, ' ');
  const root = /^[a-z]:[\\/]|^\\\\[^\\/]+[\\/][^\\/]+[\\/]?|^[\\/]/i.exec(
    text
  )?.[0];
  const [prefix, suffix] = root
    ? [root, text.slice(root.length)]
    : splitPathLabel(text);
  const [copyFeedback, setCopyFeedback] = useState<string>();

  useEffect(() => {
    if (!copyFeedback) return;
    const timeout = window.setTimeout(() => setCopyFeedback(undefined), 3000);
    return () => window.clearTimeout(timeout);
  }, [copyFeedback]);

  async function copyPath(): Promise<void> {
    try {
      // Supply the lazy lookup as clipboard data so the write starts on click.
      if (resolvePath) {
        await navigator.clipboard.write([
          new ClipboardItem({
            'text/plain': resolvePath().then(
              (resolved) => new Blob([resolved], { type: 'text/plain' })
            ),
          }),
        ]);
      } else {
        await navigator.clipboard.writeText(path);
      }
      setCopyFeedback('Path copied');
    } catch {
      setCopyFeedback('Could not copy path');
    }
  }

  return (
    <span
      className={clsx(
        'inline-flex min-w-0 max-w-full items-center gap-1 whitespace-pre',
        className
      )}
    >
      <Code title={path} className="flex min-w-0 select-text">
        {root ? (
          <>
            <span className="shrink-0">{prefix}</span>
            {/* Put the ellipsis on the left without reversing the path text. */}
            <span dir="rtl" className="min-w-0 truncate">
              <span dir="ltr">{suffix}</span>
            </span>
          </>
        ) : (
          <>
            <span className="min-w-[min(2ch,100%)] flex-1 truncate">
              {prefix}
            </span>
            <span className="flex min-w-0 justify-end overflow-hidden">
              {suffix}
            </span>
          </>
        )}
      </Code>
      <Tooltip
        content={copyFeedback ?? 'Copy path'}
        side={tooltipSide}
        className="shrink-0 whitespace-normal"
      >
        <Button
          size="sm"
          square
          ariaLabel="Copy path"
          onClick={() => void copyPath()}
        >
          <CopyIcon size={13} />
        </Button>
      </Tooltip>
      <Tooltip
        content="Open folder"
        side={tooltipSide}
        className="shrink-0 whitespace-normal"
      >
        <Button
          size="sm"
          square
          ariaLabel="Open folder"
          disabled={!onOpenFolder}
          onClick={onOpenFolder}
        >
          <ShowInFolderIcon size={13} />
        </Button>
      </Tooltip>
      <span className="sr-only" role="status">
        {copyFeedback}
      </span>
    </span>
  );
};

/** Keeps everything after the first folder or volume in the suffix. */
function splitPathLabel(text: string): [string, string] {
  const separator = /^[\\/]*[^\\/]+[\\/]+/.exec(text)?.[0];
  if (separator && separator.length < text.length) {
    return [separator, text.slice(separator.length)];
  }

  // A filename alone has no directory boundary. Split between code points.
  const characters = Array.from(text);
  const split = Math.ceil(characters.length / 2);
  return [
    characters.slice(0, split).join(''),
    characters.slice(split).join(''),
  ];
}
