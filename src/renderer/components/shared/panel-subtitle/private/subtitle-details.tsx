import type { FC } from 'react';

import { NumberInput } from '@renderer/components/ui/number-input';
import { Textarea } from '@renderer/components/ui/textarea';
import { TimecodeInput } from '@renderer/components/ui/timecode-input';
import type { SubtitleCue } from '@renderer/shared/media';

/** Props for {@link SubtitleDetails}. */
export type SubtitleDetailsProps = {
  /** The selected cue, or `undefined` to show the "select a row" hint. */
  cue?: SubtitleCue;
  /** Called with the updated cue on any edit (text, start, end, duration). */
  onChange?: (cue: SubtitleCue) => void;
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
  cue,
  onChange,
}) => {
  return (
    <div className="flex flex-none items-start gap-2.5 border-t border-line px-2.5 py-2">
      {cue ? (
        <>
          <div className="flex flex-none flex-col gap-1">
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
          <Textarea
            rows={4}
            value={cue.text}
            onChange={(text) => onChange?.({ ...cue, text })}
            className="flex-1 text-xs"
          />
        </>
      ) : (
        <p className="py-1 text-xs text-ink-soft">
          Select a row (or a block in the timeline) to edit it.
        </p>
      )}
    </div>
  );
};
