import type { FC } from 'react';

import {
  CueTable,
  type SubtitleCue,
} from '@renderer/components/shared/cue-table';
import type { SubtitleStreamDescriptor } from '@renderer/components/shared/stream-list-item';
import { Button } from '@renderer/components/ui/button';
import { Card } from '@renderer/components/ui/card';
import { Input } from '@renderer/components/ui/input';
import { Textarea } from '@renderer/components/ui/textarea';
import type { Milliseconds } from '@shared/types';
import { formatSecondsBrief, formatTimecode } from '@shared/utils/format';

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
  /** Called with the cue index and the updated cue when its text is edited. */
  onCueChange?: (index: number, cue: SubtitleCue) => void;
  /** Called with ±{@link OFFSET_STEP} by the header's − / + offset buttons. */
  onOffset?: (delta: Milliseconds) => void;
  /** Called by the "Export…" button. */
  onExport?: () => void;
  /** Called by the "Save as stream" button (stages a new pending stream). */
  onSaveAsStream?: () => void;
};

/**
 * The Subtitles panel of the Workspace screen: searchable cue table, global
 * offset nudges, export/save actions, and an editor strip for the selected
 * cue. Cue TEXT is editable here; time editing (and drag) arrives with the
 * subtitle-sync action, so the strip shows times read-only for now.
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
        `— stream #${stream.index} · ${stream.codec}${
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
          <Button
            size="sm"
            title="-100ms to all cues (or selection)"
            onClick={() => onOffset?.(-OFFSET_STEP)}
          >
            −
          </Button>
          <Button
            size="sm"
            title="+100ms to all cues (or selection)"
            onClick={() => onOffset?.(OFFSET_STEP)}
          >
            +
          </Button>
          <Button size="sm" onClick={onExport}>
            Export…
          </Button>
          <Button
            variant="primary"
            size="sm"
            title="Stages the edited subtitle as a new stream (pending job)"
            onClick={onSaveAsStream}
          >
            Save as stream
          </Button>
        </>
      }
    >
      <div className="flex min-h-0 flex-1 flex-col">
        <CueTable
          items={visibleItems}
          warnOverlaps={warnOverlaps}
          selectedIndex={selectedIndex}
          onSelectCue={(index) => onSelectCue?.(index)}
        />
        <div className="flex flex-none items-start gap-2.5 border-t border-line px-2.5 py-2">
          {selectedCue && selectedIndex !== undefined ? (
            <>
              <div className="flex flex-none flex-col gap-1 font-mono text-[11px] text-ink-soft">
                <span>Start {formatTimecode(selectedCue.start * 1000)}</span>
                <span>
                  End&nbsp;&nbsp; {formatTimecode(selectedCue.end * 1000)}
                </span>
                <span>
                  Duration{' '}
                  {formatSecondsBrief(selectedCue.end - selectedCue.start)}
                </span>
              </div>
              <Textarea
                rows={3}
                value={selectedCue.text}
                onChange={(text) =>
                  onCueChange?.(selectedIndex, { ...selectedCue, text })
                }
                className="flex-1 text-xs"
              />
            </>
          ) : (
            <p className="py-1 text-xs text-ink-soft">
              Select a row (or a block in the timeline) to edit it.
            </p>
          )}
        </div>
      </div>
    </Card>
  );
};
