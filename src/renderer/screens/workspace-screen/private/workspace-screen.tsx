import { clsx } from 'clsx';
import type { FC, ReactNode } from 'react';

import {
  useLayoutPreset,
  useLoadedMedia,
  useWorkspaceLayout,
  useWorkspacePanelOverrides,
  useWorkspaceWindowMinimum,
} from '@renderer/state/workspace';
import { LAYOUT_PANELS, WORKSPACE_LAYOUT_PRESETS } from '@shared/api';
import type { LayoutPreset, WorkspaceLayout } from '@shared/api';
import { PANEL_MIN_WIDTHS, WORKSPACE_ROW_MIN_HEIGHTS } from '@shared/constants';

import { PanelResizeHandle } from './panel-resize-handle';
import { useFileDrop } from './use-file-drop';
import { WorkspaceDemoEntry } from './workspace-demo-entry';
import { WorkspaceDropZone } from './workspace-drop-zone';
import { WorkspacePreview } from './workspace-preview';
import { WorkspaceStreams } from './workspace-streams';
import { WorkspaceSubtitles } from './workspace-subtitles';
import { WorkspaceTimeline } from './workspace-timeline';
import { PANEL_LABELS, WorkspaceToolbar } from './workspace-toolbar';

const COLUMN_MINIMUMS = {
  preview: PANEL_MIN_WIDTHS.preview,
  streams: PANEL_MIN_WIDTHS.streams,
  subs: PANEL_MIN_WIDTHS.subtitles,
};

/** Keeps the resized tracks proportional as the app window changes size. */
function resizedTracks(sizes: number[], minimums: readonly number[]): string {
  // Fractional weights below 1 can leave space unused when other tracks hit
  // their minimums. Scale the weights together so every track can fill it.
  const scale = Math.max(Number.EPSILON, Math.min(...sizes));
  return sizes
    .map((size, index) => `minmax(${minimums[index]}px, ${size / scale}fr)`)
    .join(' ');
}

/** Distributes the available share, assigning the remainder to the last track. */
function distributeShares(weights: number[], available = 1): number[] {
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let assigned = 0;
  return weights.map((weight, index) => {
    if (index === weights.length - 1) return available - assigned;
    const share = (weight / total) * available;
    assigned += share;
    return share;
  });
}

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
  const [, setPreset] = useLayoutPreset();
  const [layout, setLayout] = useWorkspaceLayout();
  const [overrides, setOverrides] = useWorkspacePanelOverrides();
  const visiblePanels = LAYOUT_PANELS.filter(
    (panel) => overrides.visibility?.[panel] ?? Boolean(layout[panel])
  );
  const columns = visiblePanels.filter((panel) => panel !== 'timeline');
  useWorkspaceWindowMinimum(media ? visiblePanels : []);
  const columnMinimums = columns.map((panel) => COLUMN_MINIMUMS[panel]);
  const defaults = WORKSPACE_LAYOUT_PRESETS.all;
  const hasAddedColumn = columns.some((panel) => !layout[panel]);
  const widths = columns.map(
    (panel) =>
      (hasAddedColumn ? overrides.columnWeights?.[panel] : undefined) ??
      layout[panel]?.[0] ??
      defaults[panel]![0]
  );
  const showTimeline = visiblePanels.includes('timeline');
  const timelineHeight =
    layout.timeline?.[1] ?? overrides.timelineHeight ?? defaults.timeline![1];
  const splitRows = showTimeline && columns.length > 0;

  const togglePanel = (panel: LayoutPreset): void => {
    setOverrides((current) => ({
      ...current,
      visibility: {
        ...current.visibility,
        [panel]: !visiblePanels.includes(panel),
      },
    }));
  };

  const resizeColumns = (tracks: number[], commit: boolean): void => {
    const available = widths.reduce((sum, width) => sum + width, 0);
    const shares = distributeShares(tracks, available);
    if (hasAddedColumn) {
      setOverrides((current) => {
        const columnWeights = { ...current.columnWeights };
        columns.forEach((panel, index) => {
          columnWeights[panel] = shares[index]!;
        });
        return { ...current, columnWeights };
      });
      return;
    }

    const next: WorkspaceLayout = { ...layout };
    columns.forEach((panel, index) => {
      next[panel] = [shares[index]!, layout[panel]![1]];
    });
    setLayout(next, commit);
  };

  const resizeRows = (tracks: number[], commit: boolean): void => {
    const [upper, lower] = distributeShares(tracks);
    if (!layout.timeline) {
      setOverrides((current) => ({ ...current, timelineHeight: lower! }));
      return;
    }

    const next: WorkspaceLayout = { ...layout, timeline: [1, lower!] };
    for (const panel of LAYOUT_PANELS) {
      if (panel !== 'timeline' && layout[panel]) {
        next[panel] = [layout[panel][0], upper!];
      }
    }
    setLayout(next, commit);
  };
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

  const columnContent: Record<(typeof columns)[number], ReactNode> = {
    preview: <WorkspacePreview media={media} />,
    streams: <WorkspaceStreams />,
    subs: <WorkspaceSubtitles />,
  };

  return (
    <section
      {...dropHandlers}
      className="relative flex h-full min-h-0 flex-col"
    >
      <WorkspaceToolbar
        onPresetChange={setPreset}
        visiblePanels={visiblePanels}
        onTogglePanel={togglePanel}
      />
      <div
        style={{
          gridTemplateColumns: columns.length
            ? resizedTracks(distributeShares(widths), columnMinimums)
            : 'minmax(0, 1fr)',
          gridTemplateRows: splitRows
            ? resizedTracks(
                [1 - timelineHeight, timelineHeight],
                WORKSPACE_ROW_MIN_HEIGHTS
              )
            : 'minmax(0, 1fr)',
        }}
        className="screen-body grid flex-1 overflow-auto"
      >
        {LAYOUT_PANELS.filter((panel) => panel !== 'timeline').map((panel) => {
          const index = columns.indexOf(panel);
          const previous = columns[index - 1];
          // Keep the media element mounted so hiding Preview preserves playback.
          if (index < 0 && panel !== 'preview') return null;
          return (
            <div
              key={panel}
              className={clsx(
                'relative min-h-0 min-w-0',
                index < 0 ? 'hidden' : 'grid'
              )}
            >
              {previous && (
                <PanelResizeHandle
                  axis="columns"
                  label={`Resize ${PANEL_LABELS[previous]} and ${PANEL_LABELS[panel]}`}
                  boundary={index}
                  minimums={columnMinimums}
                  onResize={resizeColumns}
                />
              )}
              {columnContent[panel]}
            </div>
          );
        })}
        {showTimeline && (
          <div className="relative col-span-full grid min-h-0 min-w-0">
            {splitRows && (
              <PanelResizeHandle
                axis="rows"
                label="Resize Timeline"
                boundary={1}
                minimums={WORKSPACE_ROW_MIN_HEIGHTS}
                onResize={resizeRows}
              />
            )}
            <WorkspaceTimeline />
          </div>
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
