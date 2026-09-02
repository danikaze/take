import type { FC } from 'react';

import { FileInfo } from '@renderer/components/ui/file-info';
import type { FileDescriptor } from '@renderer/shared/media';

/** Props for {@link AppStatusBar}. */
export type AppStatusBarProps = {
  /**
   * The loaded file, summarized on the left; omitted shows a
   * `no file loaded` hint instead.
   */
  file?: FileDescriptor;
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
};

/**
 * The thin status bar at the app's bottom edge: file summary on the left,
 * clickable background-jobs summary on the right.
 *
 * @param props - {@link AppStatusBarProps}.
 * @returns The rendered status bar.
 */
export const AppStatusBar: FC<AppStatusBarProps> = ({
  file,
  jobsStatus,
  onJobsClick,
}) => {
  return (
    <footer className="flex items-center gap-2 border-t border-line bg-panel px-3 py-1 font-mono text-[11px] text-ink-soft">
      {file ? <FileInfo file={file} /> : <span>no file loaded</span>}
      <span className="grow" />
      {onJobsClick ? (
        <button
          type="button"
          title="Open the Jobs screen"
          onClick={onJobsClick}
          className="cursor-pointer hover:text-ink"
        >
          {jobsStatus}
        </button>
      ) : (
        <span>{jobsStatus}</span>
      )}
    </footer>
  );
};
