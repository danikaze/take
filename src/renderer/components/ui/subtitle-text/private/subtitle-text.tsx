import type { FC, ReactNode } from 'react';
import { memo } from 'react';

import { parseSubtitleMarkup } from '@shared/utils/subtitle-markup';
import type { SubtitleTextRun } from '@shared/utils/subtitle-markup';

/** Props for {@link SubtitleText}. */
export type SubtitleTextProps = {
  /** The cue's RAW text, tags included. */
  text: string;
  /** Extra classes for the wrapping span. */
  className?: string;
  /** Applies cue font faces and sizes in the video overlay. */
  useCueFont?: boolean;
};

/** One run, wrapped in the elements its styles call for. */
function renderRun(
  run: SubtitleTextRun,
  key: number,
  useCueFont: boolean
): ReactNode {
  let node: ReactNode = run.text;
  if (run.italic) {
    node = <em>{node}</em>;
  }
  if (run.bold) {
    node = <strong>{node}</strong>;
  }
  if (run.underline) {
    node = <u>{node}</u>;
  }
  if (run.strikeout) {
    node = <s>{node}</s>;
  }
  return (
    <span
      key={key}
      style={{
        color: run.color,
        fontFamily: useCueFont ? run.fontFamily : undefined,
        fontSize: useCueFont ? run.fontSize : undefined,
        lineHeight:
          useCueFont && run.fontSize !== undefined ? 'normal' : undefined,
      }}
    >
      {node}
    </span>
  );
}

/**
 * Cue text as the viewer sees it, with inline SRT and ASS styling from
 * `parseSubtitleMarkup`. THE way cue text is
 * displayed (timeline blocks, cue table, preview overlay); the editor's
 * textarea deliberately shows the raw text instead, so the tags can be
 * edited.
 *
 * @param props - {@link SubtitleTextProps}.
 * @returns The rendered span.
 * @example
 * ```tsx
 * <SubtitleText text="Run <i>now</i>!" />
 * ```
 */
export const SubtitleText: FC<SubtitleTextProps> = memo(function SubtitleText({
  text,
  className,
  useCueFont = false,
}) {
  return (
    <span className={className}>
      {parseSubtitleMarkup(text).map((run, index) =>
        renderRun(run, index, useCueFont)
      )}
    </span>
  );
});
