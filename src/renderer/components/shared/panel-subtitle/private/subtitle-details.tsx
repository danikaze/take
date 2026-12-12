import { useLayoutEffect, useRef, type FC, type Ref } from 'react';

import { NumberInput } from '@renderer/components/ui/number-input';
import { Textarea } from '@renderer/components/ui/textarea';
import { TimecodeInput } from '@renderer/components/ui/timecode-input';
import type { SubtitleCue } from '@shared/media';

/** Props for {@link SubtitleDetails}. */
export type SubtitleDetailsProps = {
  /** Identity of the active stream and cue, used to reset timing drafts. */
  cueIdentity: string;
  /** The selected cue, or `undefined` to show the "select a row" hint. */
  cue?: SubtitleCue;
  /** Called with the updated cue on any edit (text, start, end, duration). */
  onChange?: (cue: SubtitleCue, editGroup?: object) => void;
  textareaRef?: Ref<HTMLTextAreaElement>;
  highlight?: { start: number; end: number };
};

/**
 * The editor strip under the cue table: the selected cue's start, end, and
 * duration (all editable — start/end as timecodes, duration in seconds
 * moving the end) next to its text. Time fields keep the cue consistent by
 * construction: a start can't pass the end and vice versa, and the duration
 * can't go negative.
 *
 * @param props - {@link SubtitleDetailsProps}.
 * @returns The rendered strip.
 */
export const SubtitleDetails: FC<SubtitleDetailsProps> = ({
  cueIdentity,
  cue,
  onChange,
  textareaRef,
  highlight,
}) => {
  const mirror = useRef<HTMLDivElement>(null);
  const mark = useRef<HTMLElement>(null);
  const textEditGroup = useRef<object | undefined>(undefined);
  const showHighlight = highlight && highlight.end > highlight.start;

  useLayoutEffect(() => {
    textEditGroup.current = undefined;
  }, [cueIdentity]);

  useLayoutEffect(() => {
    if (!mirror.current || !mark.current) return;
    mirror.current.scrollTop = Math.max(0, mark.current.offsetTop - 6);
  }, [highlight, cue?.text]);

  return (
    <div className="flex flex-none items-start gap-2.5 border-t border-line px-2.5 py-2">
      {cue ? (
        <>
          <div key={cueIdentity} className="flex flex-none flex-col gap-1">
            <label className="flex items-center gap-1.5 text-[11px] text-ink-soft">
              <span className="w-12 flex-none">Start</span>
              <TimecodeInput
                size="sm"
                className="w-26"
                value={cue.start}
                max={cue.end}
                onChange={(start) => onChange?.({ ...cue, start })}
              />
            </label>
            <label className="flex items-center gap-1.5 text-[11px] text-ink-soft">
              <span className="w-12 flex-none">End</span>
              <TimecodeInput
                size="sm"
                className="w-26"
                value={cue.end}
                min={cue.start}
                onChange={(end) => onChange?.({ ...cue, end })}
              />
            </label>
            <label className="flex items-center gap-1.5 text-[11px] text-ink-soft">
              <span className="w-12 flex-none">Duration</span>
              <NumberInput
                size="sm"
                min={0}
                className="w-21 font-mono"
                value={(cue.end - cue.start) / 1000}
                onChange={(seconds) =>
                  onChange?.({
                    ...cue,
                    end: cue.start + Math.round(seconds * 1000),
                  })
                }
              />
              s
            </label>
          </div>
          <div
            className="relative flex min-w-0 flex-1"
            data-cue-text-editor
            onBlur={() => {
              textEditGroup.current = undefined;
            }}
          >
            <Textarea
              ref={textareaRef}
              rows={4}
              value={cue.text}
              onChange={(text) =>
                onChange?.({ ...cue, text }, (textEditGroup.current ??= {}))
              }
              className="min-w-0 flex-1 text-xs"
            />
            {showHighlight && (
              <div
                aria-hidden="true"
                ref={mirror}
                className="pointer-events-none absolute inset-0 overflow-hidden rounded-md border border-line bg-app px-2.5 py-1.5 text-xs wrap-break-word whitespace-pre-wrap text-ink"
              >
                {cue.text.slice(0, highlight.start)}
                <mark ref={mark} className="bg-accent text-white">
                  {cue.text.slice(highlight.start, highlight.end)}
                </mark>
                {cue.text.slice(highlight.end)}
                {'\u200b'}
              </div>
            )}
          </div>
        </>
      ) : (
        <p className="py-1 text-xs text-ink-soft">
          Select a row (or a block in the timeline) to edit it.
        </p>
      )}
    </div>
  );
};
