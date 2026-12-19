import { clsx } from 'clsx';
import { memo, useLayoutEffect, useRef } from 'react';
import type { FC, Ref } from 'react';

import { Button } from '@renderer/components/ui/button';
import { AddIcon, RemoveIcon } from '@renderer/components/ui/icons';
import { SubtitleText } from '@renderer/components/ui/subtitle-text';
import { Tooltip } from '@renderer/components/ui/tooltip';
import { cueKey } from '@renderer/shared/cue-identity';
import type { CueSelectionModifiers } from '@renderer/shared/cue-move';
import type { OverlapWarning } from '@shared/api';
import type { SubtitleCue } from '@shared/media';
import { formatSecondsBrief, formatTimecode } from '@shared/utils/format';

/**
 * One row of the {@link CueTable}: a cue plus its index in the FULL cue list,
 * so selection stays stable when rows move or are filtered.
 */
export type CueTableItem = {
  /** The cue's index in the full, unfiltered cue list. */
  index: number;
  /** Chronological row number before filtering, if different from its index. */
  number?: number;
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
  selectedIndices?: ReadonlySet<number>;
  /** Changes when the Timeline requests that the selected row be revealed. */
  revealRequest?: number;
  /** Uses the Timeline's secondary track color for the selected row. */
  secondaryTrack?: boolean;
  /** Called with the cue's full-list index when a row is clicked. */
  onSelectCue?: (index: number, modifiers?: CueSelectionModifiers) => void;
  onAddCueAfter?: (index: number) => void;
  onRemoveCue?: (index: number) => void;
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
export const CueTable: FC<CueTableProps> = memo(function CueTable({
  items,
  selectedIndex,
  selectedIndices,
  revealRequest,
  secondaryTrack,
  onSelectCue,
  onAddCueAfter,
  onRemoveCue,
  overlapWarning = 'never',
  multilingual,
}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLTableSectionElement>(null);
  const selectedRowRef = useRef<HTMLTableRowElement>(null);
  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const row = selectedRowRef.current;
    if (!revealRequest || !viewport || !row) return;

    const bounds = viewport.getBoundingClientRect();
    const visibleTop = bounds.top + (headerRef.current?.offsetHeight ?? 0);
    const visibleBottom = bounds.top + viewport.clientHeight;
    const rowBounds = row.getBoundingClientRect();
    if (
      rowBounds.top < visibleTop ||
      rowBounds.height > visibleBottom - visibleTop
    ) {
      viewport.scrollTop += rowBounds.top - visibleTop;
    } else if (rowBounds.bottom > visibleBottom) {
      viewport.scrollTop += rowBounds.bottom - visibleBottom;
    }
  }, [revealRequest]);

  const previousByLanguage = new Map<string | undefined, SubtitleCue>();
  const hasActions = !!(onAddCueAfter || onRemoveCue);
  const selectedBackground = secondaryTrack
    ? 'bg-secondary-track-soft'
    : 'bg-accent-soft';
  return (
    <div ref={viewportRef} className="min-h-0 flex-1 overflow-auto">
      <table className="w-full border-collapse text-xs">
        <thead ref={headerRef}>
          <tr>
            {['#', 'Start', 'End', 'Dur', 'Text'].map((header) => (
              <th
                key={header}
                className="sticky top-0 z-10 border-b border-line bg-panel px-2 py-1.5 text-left text-[11px] tracking-wider text-ink-soft uppercase"
              >
                {header}
              </th>
            ))}
            {hasActions && (
              <th
                scope="col"
                className="sticky top-0 z-10 border-b border-line bg-panel"
              >
                <span className="sr-only">Actions</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {items.map(({ index, number, cue, language }, position) => {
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
            const selected =
              selectedIndices?.has(index) ?? index === selectedIndex;
            const background = selected
              ? selectedBackground
              : overlaps || cue.end === cue.start
                ? 'bg-danger-soft'
                : 'hover:bg-app';
            return (
              <CueRow
                key={cueKey(cue)}
                index={index}
                number={number}
                cue={cue}
                language={language}
                rowRef={index === selectedIndex ? selectedRowRef : undefined}
                selected={selected}
                background={background}
                onSelectCue={onSelectCue}
                onAddCueAfter={onAddCueAfter}
                onRemoveCue={onRemoveCue}
              />
            );
          })}
        </tbody>
      </table>
    </div>
  );
});

type CueRowProps = CueTableItem &
  Pick<CueTableProps, 'onSelectCue' | 'onAddCueAfter' | 'onRemoveCue'> & {
    rowRef?: Ref<HTMLTableRowElement>;
    background: string;
    selected: boolean;
  };

const CueRow = memo(function CueRow({
  index,
  number,
  cue,
  language,
  rowRef,
  background,
  selected,
  onSelectCue,
  onAddCueAfter,
  onRemoveCue,
}: CueRowProps) {
  return (
    <tr
      ref={rowRef}
      aria-selected={selected}
      onClick={(event) => {
        const selection = event.currentTarget.ownerDocument.getSelection();
        if (
          !event.shiftKey &&
          !event.ctrlKey &&
          !event.metaKey &&
          selection &&
          !selection.isCollapsed &&
          selection.containsNode(event.currentTarget, true)
        )
          return;
        onSelectCue?.(index, event);
      }}
      className={clsx('group cursor-pointer align-top', background)}
    >
      <td className="w-8 border-b border-line-soft px-2 py-1 font-mono text-[11px] text-ink-soft">
        {number ?? index + 1}
      </td>
      <td className="w-24 border-b border-line-soft px-2 py-1 font-mono text-[11px] whitespace-nowrap">
        {formatTimecode(cue.start)}
      </td>
      <td className="w-24 border-b border-line-soft px-2 py-1 font-mono text-[11px] whitespace-nowrap">
        {formatTimecode(cue.end)}
      </td>
      <td
        title={cue.end === cue.start ? 'Zero-duration cue' : undefined}
        className={clsx(
          'w-14 border-b border-line-soft px-2 py-1 font-mono text-[11px]',
          cue.end === cue.start ? 'text-danger font-bold' : 'text-ink-soft'
        )}
      >
        {formatSecondsBrief((cue.end - cue.start) / 1000)}
      </td>
      <td
        lang={language}
        className="cursor-text border-b border-line-soft px-2 py-1 text-ink select-text"
      >
        <SubtitleText text={cue.text} />
      </td>
      {(onAddCueAfter || onRemoveCue) && (
        <td className="w-px border-b border-line-soft px-1 py-0.5">
          <div className="pointer-events-none flex gap-1 opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 group-has-focus-visible:pointer-events-auto group-has-focus-visible:opacity-100">
            {onAddCueAfter && (
              <Tooltip content="Add cue after this one" align="end">
                <Button
                  size="sm"
                  square
                  ariaLabel="Add cue after"
                  onClick={(event) => {
                    event.stopPropagation();
                    onAddCueAfter(index);
                  }}
                >
                  <AddIcon size={13} />
                </Button>
              </Tooltip>
            )}
            {onRemoveCue && (
              <Tooltip content="Remove this cue" align="end">
                <Button
                  variant="danger"
                  size="sm"
                  square
                  ariaLabel="Remove cue"
                  onClick={(event) => {
                    event.stopPropagation();
                    onRemoveCue(index);
                  }}
                >
                  <RemoveIcon size={13} />
                </Button>
              </Tooltip>
            )}
          </div>
        </td>
      )}
    </tr>
  );
});
