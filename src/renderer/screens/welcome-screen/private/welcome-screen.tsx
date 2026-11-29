import { clsx } from 'clsx';
import type { FC } from 'react';

import appIcon from '@renderer/assets/app-icon.svg';
import { Button } from '@renderer/components/ui/button';
import { Card } from '@renderer/components/ui/card';
import { OpenMediaIcon, WarningIcon } from '@renderer/components/ui/icons';
import { useFileDrop } from '@renderer/screens/use-file-drop';
import { useAppConstants } from '@renderer/shared/app-constants';
import { useFfmpegResolution } from '@renderer/state/ffmpeg';
import { openFfmpegInstaller } from '@renderer/state/ffmpeg-install';
import { useRecentMediaFiles } from '@renderer/state/recent-media';
import {
  openDroppedFile,
  openMedia,
  pickAndOpenMedia,
} from '@renderer/state/workspace';
import { unavailableBinaries } from '@shared/api';
import { fileBaseName } from '@shared/utils/file-path';

import { WorkspaceDemoEntry } from './workspace-demo-entry';

/**
 * Shows the app name, binary setup warning, file picker and recent media
 * while the workspace is empty.
 *
 * @returns The rendered Welcome screen.
 */
export const WelcomeScreen: FC = () => {
  const { productName } = useAppConstants();
  const resolution = useFfmpegResolution();
  const ffmpegStatus = resolution?.active;
  const missingBinaries = ffmpegStatus ? unavailableBinaries(ffmpegStatus) : [];
  const needsSetup = missingBinaries.length > 0;
  const canOpen = Boolean(resolution) && !needsSetup;
  const files = useRecentMediaFiles();
  const { dropHandlers, isDragOver, UnsupportedFileDialog } = useFileDrop({
    onOpen: openDroppedFile,
  });

  return (
    <section
      {...(canOpen ? dropHandlers : undefined)}
      className="screen-body h-full overflow-hidden"
    >
      <div className="mx-auto flex h-full w-full max-w-2xl flex-col gap-5 py-6">
        <h1 className="flex shrink-0 items-center justify-center gap-3 text-3xl font-semibold">
          <img src={appIcon} alt="" className="size-9 shrink-0" />
          {productName}
        </h1>
        {resolution?.systemChangedOnStartup &&
          resolution.source === 'system' &&
          canOpen && (
            <p
              role="status"
              className="shrink-0 rounded-lg border border-line bg-panel p-3 text-sm"
            >
              Your system FFmpeg installation changed. Take detected ffmpeg{' '}
              {resolution.system.ffmpeg.version} and ffprobe{' '}
              {resolution.system.ffprobe.version} and will use them.
            </p>
          )}
        {needsSetup ? (
          <div className="flex shrink-0 flex-col items-center gap-3 rounded-xl border-2 border-warn bg-warn-soft p-6 text-center">
            <div role="status" className="flex items-center gap-2">
              <WarningIcon size={16} className="shrink-0 text-warn" />
              <p className="text-sm font-medium">
                {missingBinaries.join(' and ')}{' '}
                {missingBinaries.length === 1 ? 'is' : 'are'} unavailable.
              </p>
            </div>
            <Button size="sm" onClick={openFfmpegInstaller}>
              Set up ffmpeg
            </Button>
          </div>
        ) : (
          <button
            type="button"
            disabled={!canOpen}
            onClick={() => void pickAndOpenMedia()}
            className={clsx(
              'group flex shrink-0 cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed p-6 text-center',
              'hover:border-accent hover:bg-accent/5 focus-visible:outline-accent',
              isDragOver ? 'border-accent bg-accent/5' : 'border-line'
            )}
          >
            <OpenMediaIcon size={34} />
            <b>Drop a video here to start working</b>
            <span className="text-sm text-ink-soft">
              Or click to open a file
            </span>
          </button>
        )}
        <Card flush>
          <h2
            id="recent-files-heading"
            className="shrink-0 border-b border-line-soft px-3 py-2 text-sm font-semibold"
          >
            Recent files
          </h2>
          {files === 'loading' ? (
            <p className="p-3 text-sm text-ink-soft">Loading recent files…</p>
          ) : files === 'error' ? (
            <p className="p-3 text-sm text-ink-soft">
              Could not load recent files.
            </p>
          ) : files.length === 0 ? (
            <p className="p-3 text-sm text-ink-soft">No recent files.</p>
          ) : (
            <ul
              aria-labelledby="recent-files-heading"
              tabIndex={0}
              className="min-h-0 divide-y divide-line-soft overflow-y-auto overscroll-contain focus-visible:outline-accent focus-visible:outline-offset-[-2px]"
            >
              {files.map(({ path, exists }, index) => (
                <li key={path}>
                  <button
                    type="button"
                    disabled={!canOpen || !exists}
                    onClick={() => openMedia(path)}
                    style={{
                      gridTemplateColumns: `${String(files.length).length + 1}ch minmax(0, 1fr)`,
                    }}
                    className={clsx(
                      'grid w-full items-start gap-x-2 px-3 py-2 text-left text-sm focus-visible:outline-accent focus-visible:outline-offset-[-2px]',
                      exists
                        ? 'cursor-pointer hover:bg-accent/5'
                        : 'line-through opacity-50'
                    )}
                  >
                    <span className="text-right font-medium tabular-nums">
                      {index + 1}.
                    </span>
                    <span className="min-w-0 break-all">
                      <span className="block font-medium">
                        {fileBaseName(path)}
                      </span>
                      <span className="block font-mono text-xs text-ink-soft">
                        {path}
                      </span>
                    </span>
                    {!exists && (
                      <span className="sr-only">File unavailable</span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <WorkspaceDemoEntry />
      </div>
      <UnsupportedFileDialog />
    </section>
  );
};
