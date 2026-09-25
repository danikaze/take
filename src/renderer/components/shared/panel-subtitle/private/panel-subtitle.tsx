import type { FC } from 'react';

import { CueTable } from '@renderer/components/shared/cue-table';
import { Button } from '@renderer/components/ui/button';
import { Card } from '@renderer/components/ui/card';
import { Input } from '@renderer/components/ui/input';
import { Tooltip } from '@renderer/components/ui/tooltip';
import type { SubtitleCue, SubtitleStreamDescriptor } from '@shared/media';
import type { Milliseconds } from '@shared/types';
import { formatCodec } from '@shared/utils/format';

import { SubtitleDetails } from './subtitle-details';

/** How much the header's − / + buttons shift the cues by, per click. */
const OFFSET_STEP: Milliseconds = 100;

/** Props for {@link PanelSubtitle}. */
export type PanelSubtitleProps = {
  /** The subtitle stream being edited, summarized next to the title. */
  stream?: SubtitleStreamDescriptor;
  /** The stream's cues, in file order. */
  cues: readonly SubtitleCue[];
  /** Index (into `cues`) of the selected cue, if any. */
  selectedIndex?: number;
  /** Text filter applied to the cue list (kept by the caller). */
  search?: string;
  /** Tint overlapping cues red (mirrors the setting). */
  warnOverlaps?: boolean;
  /** Called with the new filter text on every keystroke. */
  onSearchChange?: (search: string) => void;
  /** Called with the cue index when a row is clicked. */
  onSelectCue?: (index: number) => void;
  /** Called with the cue index and the updated cue on any edit (text/times). */
  onCueChange?: (index: number, cue: SubtitleCue) => void;
  /** Called with ±{@link OFFSET_STEP} by the header's − / + offset buttons. */
  onOffset?: (delta: Milliseconds) => void;
  /** Called by the "Export…" button. */
  onExport?: () => void;
  /** Called by the "Save" button (stages the edits as a pending job). */
  onSaveAsStream?: () => void;
};

/**
 * The Subtitles panel of the Workspace screen: searchable cue table (the
 * scrolling part), global offset nudges, export/save actions, and the
 * always-visible editor strip pinned below the table — the selected cue's
 * text, start, end, and duration, all editable (see `SubtitleDetails`).
 *
 * @param props - {@link PanelSubtitleProps}.
 * @returns The rendered panel.
 */
export const PanelSubtitle: FC<PanelSubtitleProps> = ({
  stream,
  cues,
  selectedIndex,
  search = '',
  warnOverlaps,
  onSearchChange,
  onSelectCue,
  onCueChange,
  onOffset,
  onExport,
  onSaveAsStream,
}) => {
  const query = search.trim().toLowerCase();
  const visibleItems = cues
    .map((cue, index) => ({ index, cue }))
    .filter(({ cue }) => !query || cue.text.toLowerCase().includes(query));

  const selectedCue =
    selectedIndex !== undefined ? cues[selectedIndex] : undefined;

  return (
    <Card
      title="Subtitles"
      subtitle={
        stream &&
        `— stream #${stream.index} · ${formatCodec(stream.codec)}${
          stream.language ? ` · ${stream.language}` : ''
        }`
      }
      flush
      actions={
        <>
          <Input
            size="sm"
            value={search}
            onChange={(value) => onSearchChange?.(value)}
            placeholder="Search…"
            type="search"
            className="w-28"
          />
          <span className="text-[11px] text-ink-soft">offset</span>
          <Tooltip content="-100ms to all cues (or selection)">
            <Button size="sm" onClick={() => onOffset?.(-OFFSET_STEP)}>
              −
            </Button>
          </Tooltip>
          <Tooltip content="+100ms to all cues (or selection)">
            <Button size="sm" onClick={() => onOffset?.(OFFSET_STEP)}>
              +
            </Button>
          </Tooltip>
          <Button size="sm" onClick={onExport}>
            Export…
          </Button>
          <Tooltip
            align="end"
            content="Saves the edited subtitle (staged as a pending job)"
          >
            <Button variant="primary" size="sm" onClick={onSaveAsStream}>
              Save
            </Button>
          </Tooltip>
        </>
      }
    >
      <CueTable
        items={visibleItems}
        warnOverlaps={warnOverlaps}
        selectedIndex={selectedIndex}
        onSelectCue={(index) => onSelectCue?.(index)}
      />
      <SubtitleDetails
        key={selectedIndex}
        cue={selectedCue}
        onChange={(cue) => {
          if (selectedIndex === undefined) return;
          onCueChange?.(selectedIndex, cue);
        }}
      />
    </Card>
  );
};
