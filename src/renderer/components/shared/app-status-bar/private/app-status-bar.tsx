import type { FC } from 'react';

import { FileInfo } from '@renderer/components/ui/file-info';
import { WarningIcon } from '@renderer/components/ui/icons';
import type { FileDescriptor } from '@shared/media';

/** Props for {@link AppStatusBar}. */
export type AppStatusBarProps = {
  /**
   * The loaded file, summarized on the left; omitted shows a
   * `no file loaded` hint instead.
   */
  file?: FileDescriptor;
  /** Opens the loaded file's containing folder. */
  onShowFolder?: () => void;
  /**
   * Right side: background-jobs summary (e.g. `2 jobs running`) or
   * `no background jobs`.
   */
  jobsStatus: string;
  /**
   * Called when the jobs summary is clicked (the shell navigates to the Jobs
   * screen). Omitted renders the summary as plain, non-clickable text.
   */
  onJobsClick?: () => void;
  /**
   * A notice that REPLACES the jobs summary while the app can't do its work
   * (`ffmpeg not available · set up` — the degraded state of roadmap 4.6).
   * Omitted shows the jobs summary.
   */
  warning?: string;
  /**
   * Called when the warning is clicked (the shell opens Settings at the
   * section that fixes it). Omitted renders the warning as plain text.
   */
  onWarningClick?: () => void;
  /** Optional update notice shown alongside the jobs summary. */
  update?: { text: string; onClick: () => void };
};

/**
 * The thin status bar at the app's bottom edge: file summary on the left,
 * clickable background-jobs summary on the right — or, while something
 * blocks the app's work, a clickable warning in its place.
 *
 * @param props - {@link AppStatusBarProps}.
 * @returns The rendered status bar.
 */
export const AppStatusBar: FC<AppStatusBarProps> = ({
  file,
  onShowFolder,
  jobsStatus,
  onJobsClick,
  warning,
  onWarningClick,
  update,
}) => {
  return (
    <footer className="flex h-8 shrink-0 items-center gap-2 border-t border-line bg-panel px-3 font-mono text-[11px] whitespace-nowrap text-ink-soft">
      {file ? (
        <FileInfo file={file} align="center" onOpenFolder={onShowFolder} />
      ) : (
        <span>no file loaded</span>
      )}
      <span className="flex-auto" />
      {!warning && update && (
        <button
          type="button"
          onClick={update.onClick}
          title={update.text}
          className="min-w-0 cursor-pointer truncate text-ok hover:underline"
        >
          {update.text}
        </button>
      )}
      {warning !== undefined ? (
        <WarningNotice text={warning} onClick={onWarningClick} />
      ) : onJobsClick ? (
        <button
          type="button"
          title="Open the Jobs screen"
          onClick={onJobsClick}
          className="shrink-0 cursor-pointer hover:text-ink"
        >
          {jobsStatus}
        </button>
      ) : (
        <span className="shrink-0">{jobsStatus}</span>
      )}
    </footer>
  );
};

/** Props for {@link WarningNotice}. */
type WarningNoticeProps = {
  /** The notice text. */
  text: string;
  /** Click handler; omitted renders plain text. */
  onClick?: () => void;
};

/** The warning slot: a warning glyph and the text, clickable when handled. */
const WarningNotice: FC<WarningNoticeProps> = ({ text, onClick }) => {
  const content = (
    <>
      <WarningIcon size={13} className="shrink-0" />
      <span className="truncate">{text}</span>
    </>
  );
  if (!onClick) {
    return (
      <span
        title={text}
        className="inline-flex min-w-0 items-center gap-1 text-warn"
      >
        {content}
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={onClick}
      title={text}
      className="inline-flex min-w-0 cursor-pointer items-center gap-1 text-warn hover:underline"
    >
      {content}
    </button>
  );
};
