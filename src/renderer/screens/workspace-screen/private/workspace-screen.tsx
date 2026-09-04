import { clsx } from 'clsx';
import type { FC } from 'react';

import { useLayoutPreset, useLoadedMedia } from '@renderer/state/workspace';
import type { LayoutPreset } from '@renderer/state/workspace';
import { PANEL_MIN_WIDTHS } from '@shared/constants';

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
 * @returns The rendered Workspace screen.
 */
export const WorkspaceScreen: FC = () => {
  const { media, loadDemoMedia, loadRealMedia } = useLoadedMedia();
  const [preset, setPreset] = useLayoutPreset();

  if (!media) {
    return (
      <section className="flex h-full flex-col">
        <WorkspaceDropZone
          onOpen={(file) => (file ? loadRealMedia(file) : loadDemoMedia())}
        />
      </section>
    );
  }

  return (
    <section className="flex h-full min-h-0 flex-col">
      <WorkspaceToolbar preset={preset} onPresetChange={setPreset} />
      <div
        style={{ gridTemplateColumns: LAYOUT_GRID_COLUMNS[preset] }}
        className={clsx(
          'grid min-h-0 flex-1 gap-2 overflow-x-auto p-2',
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
              <WorkspaceTimeline media={media} />
            </div>
          </>
        )}
      </div>
    </section>
  );
};
