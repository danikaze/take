import type { FC } from 'react';

import { CueTable } from '@renderer/components/shared/cue-table';
import { Button } from '@renderer/components/ui/button';
import { Card } from '@renderer/components/ui/card';
import { LanguageFlag } from '@renderer/components/ui/icons';
import { Input } from '@renderer/components/ui/input';
import { Spinner } from '@renderer/components/ui/spinner';
import { Tooltip } from '@renderer/components/ui/tooltip';
import type { MediaQueryErrorKind, OverlapWarning } from '@shared/api';
import { MERGED_SUBTITLE_LANGUAGE } from '@shared/jobs';
import type { SubtitleCue, SubtitleStreamDescriptor } from '@shared/media';
import type { Milliseconds } from '@shared/types';
import { formatCodec } from '@shared/utils/format';
import { stripSubtitleMarkup } from '@shared/utils/subtitle-markup';

import { SubtitleDetails } from './subtitle-details';

/** How much the header's − / + buttons shift the cues by, per click. */
const OFFSET_STEP: Milliseconds = 100;

/** Props for {@link PanelSubtitle}. */
export type PanelSubtitleProps = {
  /** The subtitle stream being edited, summarized next to the title. */
  stream?: SubtitleStreamDescriptor;
  /** Shows an explanation in place of the cue editor for unsupported codecs. */
  unsupportedKind?: 'bitmap' | 'unknown';
  /** The stream's cues, in file order (text raw — the table renders it formatted). */
  cues: readonly SubtitleCue[];
  /** Language tags inferred for the full cue list. */
  cueLanguages?: readonly (string | undefined)[];
  /** Playback duration used to limit forward offsets, when known. */
  duration?: Milliseconds;
  /** Shows cues without editing or exporting the stream. */
  readOnly?: boolean;
  /** The stream's cues are still being read: the body shows a loading state instead of the table. */
  loading?: boolean;
  /** The cue read failed: the body shows the reason instead of the table. */
  readError?: MediaQueryErrorKind;
  /** Index (into `cues`) of the selected cue, if any. */
  selectedIndex?: number;
  /** Uses the Timeline's secondary track color for the selected cue. */
  secondaryTrack?: boolean;
  /** Text filter applied to the cue list (kept by the caller). */
  search?: string;
  /** Tint overlapping cues red (mirrors the setting). */
  overlapWarning?: OverlapWarning;
  /** Called with the new filter text on every keystroke. */
  onSearchChange?: (search: string) => void;
  /** Called with the cue index when a row is clicked. */
  onSelectCue?: (index: number) => void;
  /** Called with the cue index and the updated cue on any edit (text/times). */
  onCueChange?: (index: number, cue: SubtitleCue) => void;
  /** Called with ±{@link OFFSET_STEP} by the header's − / + offset buttons. */
  onOffset?: (delta: Milliseconds) => void;
  /** Whether the current stream can be exported or its edits saved. */
  canExport?: boolean;
  canSave?: boolean;
  /** Called by the "Export…" button. */
  onExport?: (start: boolean) => void;
  /** Called by the "Save" button (stages the edits as a pending job). */
  onSaveAsStream?: () => void;
};

/** The failure copy per query error kind. */
const READ_FAILURE_COPY: Record<MediaQueryErrorKind, string> = {
  'binary-unavailable': "ffmpeg is not available, so the cues can't be read.",
  'not-found': 'The file could not be found anymore.',
  'unreadable': 'The cues of this stream could not be read.',
  'timeout': 'Reading this stream took too long.',
  'cancelled': 'Reading this stream was cancelled.',
};

/**
 * The Subtitles panel of the Workspace screen: searchable cue table (the
 * scrolling part), global offset nudges, export/save actions, and the
 * always-visible editor strip pinned below the table — the selected cue's
 * text, start, end, and duration, all editable (see `SubtitleDetails`).
 * While the stream's cues are still being read the table gives way to a
 * loading state, and to the reason when the read failed. Search matches
 * the cue text with its inline tags stripped, so `i` doesn't hit every
 * `<i>`.
 *
 * @param props - {@link PanelSubtitleProps}.
 * @returns The rendered panel.
 */
export const PanelSubtitle: FC<PanelSubtitleProps> = ({
  stream,
  unsupportedKind,
  cues,
  cueLanguages,
  duration,
  readOnly,
  loading,
  readError,
  selectedIndex,
  secondaryTrack,
  search = '',
  overlapWarning,
  onSearchChange,
  onSelectCue,
  onCueChange,
  onOffset,
  canExport = true,
  canSave = true,
  onExport,
  onSaveAsStream,
}) => {
  if (unsupportedKind) {
    return (
      <Card title="Subtitles" flush>
        <p className="px-3 py-4 text-xs text-ink-soft">
          {unsupportedKind === 'bitmap'
            ? "Bitmap subtitles can't be extracted yet."
            : "Subtitles in this format can't be extracted."}
        </p>
      </Card>
    );
  }

  const query = search.trim().toLowerCase();
  const visibleItems = cues
    .map((cue, index) => ({ index, cue, language: cueLanguages?.[index] }))
    .filter(
      ({ cue }) =>
        !query || stripSubtitleMarkup(cue.text).toLowerCase().includes(query)
    );

  const selectedCue =
    selectedIndex !== undefined ? cues[selectedIndex] : undefined;
  const canOffset = !!onOffset && !loading && !readError && cues.length > 0;
  const canOffsetEarlier =
    canOffset && cues.every((cue) => cue.start >= OFFSET_STEP);
  const canOffsetLater =
    canOffset &&
    (duration === undefined ||
      duration <= 0 ||
      cues.every((cue) => cue.end < duration));

  return (
    <Card
      title="Subtitles"
      wrapHeader
      subtitle={
        stream && (
          <span className="inline-flex max-w-full items-center gap-1.5 align-middle">
            <LanguageFlag
              code={stream.language}
              streamTitle={stream.title}
              size={15}
            />
            <span className="truncate">
              {`stream #${stream.index} · ${formatCodec(stream.codec)}${
                stream.language ? ` · ${stream.language}` : ''
              }`}
            </span>
          </span>
        )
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
          {!readOnly && (
            <>
              <span className="text-[11px] text-ink-soft">offset</span>
              <Tooltip content={`Move all cues ${OFFSET_STEP} ms earlier`}>
                <Button
                  size="sm"
                  disabled={!canOffsetEarlier}
                  onClick={() => onOffset?.(-OFFSET_STEP)}
                >
                  −
                </Button>
              </Tooltip>
              <Tooltip content={`Move all cues ${OFFSET_STEP} ms later`}>
                <Button
                  size="sm"
                  disabled={!canOffsetLater}
                  onClick={() => onOffset?.(OFFSET_STEP)}
                >
                  +
                </Button>
              </Tooltip>
              <Button
                size="sm"
                disabled={!canExport || !onExport}
                onClick={(event) => onExport?.(event.ctrlKey)}
              >
                Export…
              </Button>
              <Tooltip align="end" content="Save changes to the subtitle cues">
                <Button
                  variant="primary"
                  size="sm"
                  disabled={!canSave || !onSaveAsStream}
                  onClick={onSaveAsStream}
                >
                  Save
                </Button>
              </Tooltip>
            </>
          )}
        </>
      }
    >
      {loading ? (
        <p className="flex items-center gap-2 px-3 py-4 text-xs text-ink-soft">
          <Spinner size={14} />
          Reading cues…
        </p>
      ) : readError ? (
        <p className="px-3 py-4 text-xs text-ink-soft">
          {READ_FAILURE_COPY[readError]}
        </p>
      ) : (
        <CueTable
          items={visibleItems}
          overlapWarning={overlapWarning}
          multilingual={stream?.language === MERGED_SUBTITLE_LANGUAGE}
          selectedIndex={selectedIndex}
          secondaryTrack={secondaryTrack}
          onSelectCue={(index) => onSelectCue?.(index)}
        />
      )}
      {!readOnly && (
        <SubtitleDetails
          key={selectedIndex}
          cue={selectedCue}
          onChange={(cue) => {
            if (selectedIndex === undefined) return;
            onCueChange?.(selectedIndex, cue);
          }}
        />
      )}
    </Card>
  );
};
