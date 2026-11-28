import { clsx } from 'clsx';
import type { FC } from 'react';

import { SubtitleText } from '@renderer/components/ui/subtitle-text';
import type { OverlapWarning } from '@shared/api';
import type { SubtitleCue } from '@shared/media';
import { formatSecondsBrief, formatTimecode } from '@shared/utils/format';

/**
 * One row of the {@link CueTable}: a cue plus its index in the FULL cue list,
 * so filtered views keep the file-order numbering and selection stable.
 */
export type CueTableItem = {
  /** The cue's index in the full, unfiltered cue list. */
  index: number;
  /** The cue itself. */
  cue: SubtitleCue;
  /** Language inferred for this cue, when available. */
  language?: string;
};

/** Props for {@link CueTable}. */
export type CueTableProps = {
  /** The rows to list (possibly a filtered subset), in display order. */
  items: readonly CueTableItem[];
  /** Full-list index of the selected cue, if any. */
  selectedIndex?: number;
  /** Uses the Timeline's secondary track color for the selected row. */
  secondaryTrack?: boolean;
  /** Called with the cue's full-list index when a row is clicked. */
  onSelectCue?: (index: number) => void;
  /** Which overlapping rows to tint red. */
  overlapWarning?: OverlapWarning;
  /** Cues without a language match in a multilingual track have unknown language. */
  multilingual?: boolean;
};

/**
 * The subtitle cue table: sticky header, millisecond-precision timecodes,
 * derived duration, and row selection (kept in sync with the timeline by the
 * caller). Rows carry their full-list index, so a filtered subset keeps the
 * original numbering.
 *
 * @param props - {@link CueTableProps}.
 * @returns The rendered table (scrolls inside its own container).
 */
export const CueTable: FC<CueTableProps> = ({
  items,
  selectedIndex,
  secondaryTrack,
  onSelectCue,
  overlapWarning = 'never',
  multilingual,
}) => {
  const previousByLanguage = new Map<string | undefined, SubtitleCue>();
  const selectedBackground = secondaryTrack
    ? 'bg-secondary-track-soft'
    : 'bg-accent-soft';
  return (
    <div className="min-h-0 flex-1 overflow-auto">
      <table className="w-full border-collapse text-xs">
        <thead>
          <tr>
            {['#', 'Start', 'End', 'Dur', 'Text'].map((header) => (
              <th
                key={header}
                className="sticky top-0 z-10 border-b border-line bg-panel px-2 py-1.5 text-left text-[11px] tracking-wider text-ink-soft uppercase"
              >
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {items.map(({ index, cue, language }, position) => {
            let previous: SubtitleCue | undefined;
            if (overlapWarning === 'always') {
              previous = items[position - 1]?.cue;
            } else if (
              overlapWarning === 'same-language' &&
              (language || !multilingual)
            ) {
              previous = previousByLanguage.get(language);
              previousByLanguage.set(language, cue);
            }
            const overlaps = previous !== undefined && cue.start < previous.end;
            return (
              <tr
                key={index}
                onClick={(event) => {
                  const selection =
                    event.currentTarget.ownerDocument.getSelection();
                  if (
                    selection &&
                    !selection.isCollapsed &&
                    selection.containsNode(event.currentTarget, true)
                  )
                    return;
                  onSelectCue?.(index);
                }}
                className={clsx(
                  'cursor-pointer align-top',
                  index === selectedIndex
                    ? selectedBackground
                    : overlaps
                      ? 'bg-danger-soft'
                      : 'hover:bg-app'
                )}
              >
                <td className="w-8 border-b border-line-soft px-2 py-1 font-mono text-[11px] text-ink-soft">
                  {index + 1}
                </td>
                <td className="w-24 border-b border-line-soft px-2 py-1 font-mono text-[11px] whitespace-nowrap">
                  {formatTimecode(cue.start)}
                </td>
                <td className="w-24 border-b border-line-soft px-2 py-1 font-mono text-[11px] whitespace-nowrap">
                  {formatTimecode(cue.end)}
                </td>
                <td className="w-14 border-b border-line-soft px-2 py-1 font-mono text-[11px] text-ink-soft">
                  {formatSecondsBrief((cue.end - cue.start) / 1000)}
                </td>
                <td
                  lang={language}
                  className="cursor-text border-b border-line-soft px-2 py-1 text-ink select-text"
                >
                  <SubtitleText text={cue.text} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};
