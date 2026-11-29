import { clsx } from 'clsx';
import type { FC } from 'react';

import { Button } from '@renderer/components/ui/button';
import { RunJobIcon } from '@renderer/components/ui/icons';
import { runAllJobs, useHasPlannedRuns } from '@renderer/state/jobs';
import type { LayoutPresetName } from '@renderer/state/workspace';
import { LAYOUT_PANELS } from '@shared/api';
import type { LayoutPreset } from '@shared/api';
import { LAYOUT_PRESET_LABELS } from '@shared/constants';

export const PANEL_LABELS: Record<LayoutPreset, string> = {
  preview: 'Preview',
  streams: 'Streams',
  subs: 'Subtitles',
  timeline: 'Timeline',
};

/** One layout-preset button: its label, tooltip, and mini panel glyph. */
type LayoutOption = {
  /** The preset the button activates. */
  preset: LayoutPresetName;
  /**
   * Button label — from `LAYOUT_PRESET_LABELS`, shared with the Settings
   * screen's "Default layout" options so both name a preset identically.
   */
  label: string;
  /** Tooltip naming the panels the preset shows. */
  title: string;
  /**
   * The mini glyph's `grid-template-columns` — one bar per visible panel
   * column, proportioned like the real preset.
   */
  miniColumns: string;
};

/** The layout presets, in toolbar order (mirrors the wireframe). */
const LAYOUT_OPTIONS: readonly LayoutOption[] = [
  {
    preset: 'all',
    label: LAYOUT_PRESET_LABELS.all,
    title: 'Video + Streams + Subtitles + Timeline',
    miniColumns: '2fr 1fr 1.5fr',
  },
  {
    preset: 'subs',
    label: LAYOUT_PRESET_LABELS.subs,
    title: 'Video + Subtitle editor + Timeline',
    miniColumns: '1fr 1fr',
  },
  {
    preset: 'streams',
    label: LAYOUT_PRESET_LABELS.streams,
    title: 'Video + Streams only',
    miniColumns: '1.4fr 1fr',
  },
];

/** Props for {@link WorkspaceToolbar}. */
export type WorkspaceToolbarProps = {
  /** Called with the picked preset. */
  onPresetChange: (preset: LayoutPresetName) => void;
  visiblePanels: readonly LayoutPreset[];
  onTogglePanel: (panel: LayoutPreset) => void;
};

/**
 * The workspace toolbar (visible while a file is loaded): the layout-preset
 * switches for quick panel arrangements and a shortcut to run planned jobs.
 *
 * @param props - {@link WorkspaceToolbarProps}.
 * @returns The rendered toolbar.
 */
export const WorkspaceToolbar: FC<WorkspaceToolbarProps> = ({
  onPresetChange,
  visiblePanels,
  onTogglePanel,
}) => {
  const hasPlannedRuns = useHasPlannedRuns();

  return (
    <div
      className={clsx(
        'flex flex-none flex-wrap items-center gap-2 px-2.5 py-1.5',
        'border-b border-line-soft bg-panel'
      )}
    >
      <span className="text-[11px] text-ink-soft">Layout</span>
      {LAYOUT_OPTIONS.map(({ preset: option, label, title, miniColumns }) => (
        <button
          key={option}
          type="button"
          title={title}
          onClick={() => onPresetChange(option)}
          className="inline-flex items-center gap-1.5 rounded-md border border-line bg-panel px-2 py-0.5 text-xs text-ink-soft hover:text-ink"
        >
          <span
            aria-hidden
            style={{ gridTemplateColumns: miniColumns }}
            className={clsx(
              'inline-grid h-3 w-4.5 gap-px',
              option !== 'streams' && 'grid-rows-[minmax(0,1fr)_3px]'
            )}
          >
            {miniColumns.split(' ').map((_, bar) => (
              <span key={bar} className="rounded-[1px] bg-current opacity-55" />
            ))}
            {option !== 'streams' && (
              <span className="col-span-full rounded-[1px] bg-current opacity-55" />
            )}
          </span>
          {label}
        </button>
      ))}
      <div
        role="group"
        aria-label="Workspace panels"
        className="flex flex-wrap gap-2"
      >
        {LAYOUT_PANELS.map((panel) => {
          const visible = visiblePanels.includes(panel);
          return (
            <button
              key={panel}
              type="button"
              aria-pressed={visible}
              onClick={() => onTogglePanel(panel)}
              className={clsx(
                'rounded-md border px-2 py-0.5 text-xs',
                visible
                  ? 'border-accent bg-accent-soft text-ink'
                  : 'border-line bg-panel text-ink-soft hover:text-ink'
              )}
            >
              {PANEL_LABELS[panel]}
            </button>
          );
        })}
      </div>
      {hasPlannedRuns && (
        <Button
          variant="primary"
          size="sm"
          className="ml-auto"
          onClick={runAllJobs}
        >
          <RunJobIcon size={13} />
          Run jobs
        </Button>
      )}
    </div>
  );
};
