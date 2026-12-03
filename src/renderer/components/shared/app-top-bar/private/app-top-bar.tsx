import { clsx } from 'clsx';
import type { FC } from 'react';

import { Button } from '@renderer/components/ui/button';
import { FileInfo } from '@renderer/components/ui/file-info';
import {
  AppLogoIcon,
  CloseIcon,
  OpenMediaIcon,
} from '@renderer/components/ui/icons';
import { Tooltip } from '@renderer/components/ui/tooltip';
import type { FileDescriptor } from '@shared/media';

/** Props for {@link AppTopBar}. */
export type AppTopBarProps = {
  /**
   * The app title next to the logo. Arrives asynchronously (from
   * `appApi.app.getInfo()` — see AGENTS.md "App identity & build info"), so
   * it may be briefly `undefined` on first paint; only the logo renders then.
   */
  title?: string;
  /** The loaded file; omitted when no file is open (chip is hidden). */
  file?: FileDescriptor;
  /** Opens the loaded file's containing folder. */
  onShowFolder?: () => void;
  /** Called when the "Open media…" button is clicked. */
  onOpenMedia: () => void;
  openMediaDisabled?: boolean;
  /** Called when the file chip's close button is clicked. */
  onCloseFile?: () => void;
};

/**
 * The app's top bar: identity (logo), the loaded-file chip, and the
 * "Open media…" action. Navigation deliberately lives in the nav rail
 * ({@link import('../../app-nav-bar').AppNavBar}), not here.
 *
 * @param props - {@link AppTopBarProps}.
 * @returns The rendered top bar.
 */
export const AppTopBar: FC<AppTopBarProps> = ({
  title,
  file,
  onShowFolder,
  onOpenMedia,
  openMediaDisabled,
  onCloseFile,
}) => {
  return (
    <header className="flex items-center gap-2.5 border-b border-line bg-panel px-3 py-2">
      <span
        className={clsx(
          'inline-flex shrink-0 items-center gap-1.5',
          'text-sm font-bold tracking-wide text-ink'
        )}
      >
        <AppLogoIcon size={16} />
        {title}
      </span>
      {file && (
        <span className="inline-flex min-w-0 items-center gap-2 rounded-md border border-dashed border-line px-2.5 py-0.5 text-xs">
          <FileInfo
            file={file}
            align="center"
            onOpenFolder={onShowFolder}
            tooltipSide="bottom"
          />
          <Tooltip content="Close file" side="bottom">
            <Button
              variant="ghost"
              size="sm"
              className="shrink-0"
              ariaLabel="Close file"
              onClick={onCloseFile}
            >
              <CloseIcon size={13} />
            </Button>
          </Tooltip>
        </span>
      )}
      <Button
        size="sm"
        className="ms-auto shrink-0"
        disabled={openMediaDisabled}
        onClick={onOpenMedia}
      >
        <OpenMediaIcon size={13} />
        Open media…
      </Button>
    </header>
  );
};
