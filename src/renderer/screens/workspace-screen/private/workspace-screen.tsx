import { clsx } from 'clsx';
import type { FC } from 'react';

import { useLayoutPreset, useLoadedMedia } from '@renderer/state/workspace';
import type { LayoutPreset } from '@renderer/state/workspace';
import { PANEL_MIN_WIDTHS } from '@shared/constants';

import { useFileDrop } from './use-file-drop';
import { WorkspaceDemoEntry } from './workspace-demo-entry';
import { WorkspaceDropZone } from './workspace-drop-zone';
import { WorkspacePreview } from './workspace-preview';
import { WorkspaceStreams } from './workspace-streams';
import { WorkspaceSubtitles } from './workspace-subtitles';
import { WorkspaceTimeline } from './workspace-timeline';
import { WorkspaceToolbar } from './workspace-toolbar';

/**
 * Cap on the Streams panel's column (px): the list reads fine around this
 * width, so any surplus space is better spent on the preview and the
 * subtitle editor.
 */
const STREAMS_PANEL_MAX_WIDTH = 400;

/**
 * The loaded grid's column tracks per layout preset: the wireframe's share
 * proportions over the panels' content-driven minimums (`PANEL_MIN_WIDTHS` —
 * a header's title + buttons never clip; when a preset's minimums exceed the
 * window, the grid scrolls horizontally instead). The streams column is
 * additionally capped at {@link STREAMS_PANEL_MAX_WIDTH} — in the streams
 * preset the preview is therefore the flexible track. Panels auto-place in
 * DOM order — preview, streams, subs — and the timeline spans the full
 * second row, so no named grid areas are needed. Inline styles rather than
 * Tailwind arbitrary classes: class names built from runtime values would
 * be invisible to Tailwind's static scan.
 */
const LAYOUT_GRID_COLUMNS: Record<LayoutPreset, string> = {
  all: [
    `minmax(${PANEL_MIN_WIDTHS.preview}px, 38%)`,
    `minmax(${PANEL_MIN_WIDTHS.streams}px, min(24%, ${STREAMS_PANEL_MAX_WIDTH}px))`,
    `minmax(${PANEL_MIN_WIDTHS.subtitles}px, 1fr)`,
  ].join(' '),
  subs: [
    `minmax(${PANEL_MIN_WIDTHS.preview}px, 46%)`,
    `minmax(${PANEL_MIN_WIDTHS.subtitles}px, 1fr)`,
  ].join(' '),
  streams: [
    `minmax(${PANEL_MIN_WIDTHS.preview}px, 1fr)`,
    `minmax(${PANEL_MIN_WIDTHS.streams}px, min(42%, ${STREAMS_PANEL_MAX_WIDTH}px))`,
  ].join(' '),
};

/**
 * The Workspace screen: the drop-zone empty state until a file is loaded,
 * then the panels — preview, streams, subtitle editor, timeline — arranged
 * by the toolbar's layout presets. Each panel is wired in its own private
 * component so it subscribes only to its own state slice (playback ticks
 * re-render the preview and timeline, never the grid); the single-cell
 * `grid` wrappers stretch the panels to their grid tracks.
 *
 * A file can be dropped in BOTH states — consistent with the top bar's
 * `Open media…`, which is always available: the empty state is the drop
 * zone itself (its click opens the OS picker, `pickAndOpenMedia`, like the
 * top bar; the dev-only demo entry, `WorkspaceDemoEntry`, sits under it),
 * the loaded state keeps its panels rendered and accepts the
 * drop over the whole screen, showing a "Drop to open" overlay while a file
 * drag hovers it. One `useFileDrop` instance gates both; every accepted
 * video goes to `openDroppedFile` (its OS path resolved by the preload, then
 * `openMedia`), which asks before discarding unsaved changes (the app shell
 * renders that dialog — see `state/workspace.ts`). While a file is loaded, a
 * dropped subtitle or audio file is added to it as a new stream instead
 * (`addDroppedStream` — a staged change, nothing to confirm); with nothing
 * loaded it is rejected like any other non-video file.
 *
 * @returns The rendered Workspace screen.
 */
export const WorkspaceScreen: FC = () => {
  const { media, pickAndOpenMedia, openDroppedFile, addDroppedStream } =
    useLoadedMedia();
  const [preset, setPreset] = useLayoutPreset();
  const { dropHandlers, isDragOver, UnsupportedFileDialog } = useFileDrop({
    onOpen: openDroppedFile,
    onAddStream: media ? addDroppedStream : undefined,
  });

  if (!media) {
    return (
      <section className="screen-body flex h-full flex-col">
        <WorkspaceDropZone
          onClick={() => void pickAndOpenMedia()}
          dropHandlers={dropHandlers}
          isDragOver={isDragOver}
        />
        <WorkspaceDemoEntry />
        <UnsupportedFileDialog />
      </section>
    );
  }

  return (
    <section
      {...dropHandlers}
      className="relative flex h-full min-h-0 flex-col"
    >
      <WorkspaceToolbar preset={preset} onPresetChange={setPreset} />
      <div
        style={{ gridTemplateColumns: LAYOUT_GRID_COLUMNS[preset] }}
        className={clsx(
          'screen-body grid flex-1 overflow-x-auto',
          preset !== 'streams' && 'grid-rows-[1fr_168px]'
        )}
      >
        <div className="grid min-h-0 min-w-0">
          <WorkspacePreview media={media} />
        </div>
        {preset !== 'subs' && (
          <div className="grid min-h-0 min-w-0">
            <WorkspaceStreams />
          </div>
        )}
        {preset !== 'streams' && (
          <>
            <div className="grid min-h-0 min-w-0">
              <WorkspaceSubtitles />
            </div>
            <div
              className={clsx(
                'grid min-h-0 min-w-0',
                preset === 'all' ? 'col-span-3' : 'col-span-2'
              )}
            >
              <WorkspaceTimeline />
            </div>
          </>
        )}
      </div>
      {isDragOver && (
        <div
          className={clsx(
            'pointer-events-none absolute inset-2 z-10',
            'flex items-center justify-center',
            'rounded-xl border-2 border-dashed border-accent bg-accent/10'
          )}
        >
          <span
            className={clsx(
              'flex flex-col items-center gap-0.5 rounded-md px-3 py-1.5',
              'border border-line bg-panel shadow-lg'
            )}
          >
            <span className="text-sm font-semibold text-ink">Drop to open</span>
            <span className="text-xs text-ink-soft">
              Subtitle and audio files are added as streams
            </span>
          </span>
        </div>
      )}
      <UnsupportedFileDialog />
    </section>
  );
};
