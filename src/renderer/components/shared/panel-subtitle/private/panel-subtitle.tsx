import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FC,
  type Ref,
} from 'react';

import { CueTable } from '@renderer/components/shared/cue-table';
import { Button } from '@renderer/components/ui/button';
import { Card } from '@renderer/components/ui/card';
import { useDialog } from '@renderer/components/ui/dialog';
import {
  AddIcon,
  LanguageFlag,
  WarningIcon,
} from '@renderer/components/ui/icons';
import { Input } from '@renderer/components/ui/input';
import { Spinner } from '@renderer/components/ui/spinner';
import { Tooltip } from '@renderer/components/ui/tooltip';
import { cueTimingSource } from '@renderer/shared/cue-identity';
import type { CueSelectionModifiers } from '@renderer/shared/cue-move';
import type { MediaQueryErrorKind, OverlapWarning } from '@shared/api';
import { MERGED_SUBTITLE_LANGUAGE } from '@shared/jobs';
import type { SubtitleCue, SubtitleStreamDescriptor } from '@shared/media';
import { cueIndicesByStart } from '@shared/media';
import type { SubtitleEncodingChoice } from '@shared/media/subtitle-encodings';
import type { Milliseconds } from '@shared/types';
import { formatCodec } from '@shared/utils/format';
import { stripSubtitleMarkup } from '@shared/utils/subtitle-markup';

import { SubtitleActions } from './subtitle-actions';
import { SubtitleDetails } from './subtitle-details';
import {
  SubtitleFindReplace,
  type CueTextRange,
} from './subtitle-find-replace';
import { SubtitleOffsetControls } from './subtitle-offset-controls';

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
  encoding?: {
    value: SubtitleEncodingChoice;
    embedded?: boolean;
    source?: string;
    warning?: boolean;
    onChange?: (
      encoding: SubtitleEncodingChoice
    ) => void | Promise<string | undefined>;
  };
  /** Index (into `cues`) of the selected cue, if any. */
  selectedIndex?: number;
  selectedIndices?: ReadonlySet<number>;
  cueRevealRequest?: number;
  /** Uses the Timeline's secondary track color for the selected cue. */
  secondaryTrack?: boolean;
  /** Text filter applied to the cue list (kept by the caller). */
  search?: string;
  searchRef?: Ref<HTMLInputElement>;
  registerFindReplace?: (open: () => void) => () => void;
  /** Tint overlapping cues red (mirrors the setting). */
  overlapWarning?: OverlapWarning;
  /** Called with the new filter text on every keystroke. */
  onSearchChange?: (search: string) => void;
  /** Called with the cue index when a row is clicked. */
  onSelectCue?: (index: number, modifiers?: CueSelectionModifiers) => void;
  onRevealCue?: (index: number) => void;
  onSelectMatchingCues?: (indices: readonly number[]) => void;
  /** Called with the cue index and the updated cue on any edit (text/times). */
  onCueChange?: (index: number, cue: SubtitleCue, editGroup?: object) => void;
  onReplaceCueTexts?: (updates: ReadonlyMap<number, string>) => void;
  onAddCueAfter?: (index?: number) => void;
  onRemoveCue?: (index: number) => void;
  /** Called with the signed step chosen by the header's − / + buttons. */
  onOffset?: (delta: Milliseconds) => void;
  conversion?: { key: number | string; sourceFps?: number; mediaFps?: number };
  distributeDisabledReason?: string;
  onDistribute?: (key: number | string) => void;
  onConvertRate?: (
    key: number | string,
    sourceFps: number,
    targetFps: number
  ) => void;
  /** Whether the selected track can be exported. */
  canExport?: boolean;
  canRevert?: boolean;
  /** Whether the selected track has pending cue edits. */
  edited?: boolean;
  /** Called by the "Export…" button. */
  onExport?: (start: boolean) => void;
  /** Restores the track’s original cues. */
  onRevert?: () => void;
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
  encoding,
  selectedIndex,
  selectedIndices,
  cueRevealRequest,
  secondaryTrack,
  search = '',
  searchRef,
  registerFindReplace,
  overlapWarning,
  onSearchChange,
  onSelectCue,
  onRevealCue,
  onSelectMatchingCues,
  onCueChange,
  onReplaceCueTexts,
  onAddCueAfter,
  onRemoveCue,
  onOffset,
  conversion,
  distributeDisabledReason,
  onDistribute,
  onConvertRate,
  canExport = true,
  canRevert = true,
  edited,
  onExport,
  onRevert,
}) => {
  const [findTrack, setFindTrack] = useState<number | string>();
  const [textRange, setTextRange] = useState<
    CueTextRange & { trackKey?: number | string }
  >();
  const textarea = useRef<HTMLTextAreaElement>(null);
  const trackKey = conversion?.key ?? stream?.index;
  const cueIdentity = JSON.stringify([trackKey, selectedIndex]);
  const previousCueIdentity = useRef(cueIdentity);
  const canFindReplace =
    trackKey !== undefined &&
    !readOnly &&
    !loading &&
    !readError &&
    !unsupportedKind &&
    !!(onRevealCue ?? onSelectCue) &&
    !!onReplaceCueTexts;
  const findOpen = canFindReplace && trackKey === findTrack;
  const openFindReplace = useCallback(() => {
    setTextRange(undefined);
    setFindTrack(trackKey);
  }, [trackKey]);

  useEffect(() => {
    if (canFindReplace) return registerFindReplace?.(openFindReplace);
  }, [canFindReplace, openFindReplace, registerFindReplace]);

  const selectedRange =
    textRange?.trackKey === trackKey && textRange?.index === selectedIndex
      ? textRange
      : undefined;

  useLayoutEffect(() => {
    const cueChanged = previousCueIdentity.current !== cueIdentity;
    previousCueIdentity.current = cueIdentity;
    if (selectedRange)
      textarea.current?.setSelectionRange(
        selectedRange.start,
        selectedRange.end
      );
    else if (cueChanged) textarea.current?.setSelectionRange(0, 0);
  }, [cueIdentity, selectedRange, cues]);

  const { show: showRevert, Dialog: RevertDialog } = useDialog({
    title: 'Revert subtitle edits?',
    children: <p>This restores the selected track’s original cues.</p>,
    actions: [
      { label: 'Cancel', onClick: ({ close }) => close() },
      {
        label: 'Revert all edits',
        type: 'danger',
        onClick: ({ close }) => {
          onRevert?.();
          close();
        },
      },
    ],
  });

  const timings = cueTimingSource(cues);
  const orderedIndices = useMemo(() => cueIndicesByStart(timings), [timings]);
  const query = search.trim().toLowerCase();
  const visibleItems = useMemo(
    () =>
      orderedIndices
        .map((index, position) => ({
          index,
          number: position + 1,
          cue: cues[index]!,
          language: cueLanguages?.[index],
        }))
        .filter(
          ({ cue }) =>
            !query ||
            stripSubtitleMarkup(cue.text).toLowerCase().includes(query)
        ),
    [orderedIndices, cues, cueLanguages, query]
  );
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

  const selectedCue =
    selectedIndex !== undefined ? cues[selectedIndex] : undefined;
  const charset = encoding?.source?.toUpperCase();
  const canAddCue = !!stream && !readOnly && !loading && !readError;

  return (
    <Card
      title="Subtitles"
      wrapHeader
      actionsClassName="min-w-0 basis-full"
      titleActions={
        stream && (
          <span className="flex min-w-0 flex-1 items-center gap-1.5 text-[11px] text-ink-soft">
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
            {edited && (
              <span className="shrink-0">
                · <strong>edited</strong>
              </span>
            )}
            {encoding && (
              <span className="ml-auto inline-flex shrink-0 items-center gap-1 whitespace-nowrap">
                {charset && charset !== 'UTF-8'
                  ? `${charset} → UTF-8`
                  : charset}
                {encoding.warning && (
                  <Tooltip
                    align="end"
                    side="bottom"
                    focusable
                    content={
                      <span>
                        The charset couldn&apos;t be detected.
                        <br />
                        Some characters could not be decoded.
                        <br />
                        Try opening it with a different charset.
                      </span>
                    }
                  >
                    <WarningIcon
                      size={15}
                      className="text-warn"
                      title="Subtitle encoding warning"
                    />
                  </Tooltip>
                )}
              </span>
            )}
          </span>
        )
      }
      flush
      actions={
        <>
          {onAddCueAfter && (
            <Button
              size="sm"
              className="shrink-0"
              disabled={!canAddCue}
              onClick={() => onAddCueAfter()}
            >
              <AddIcon size={13} className="shrink-0" />
              <span>Add cue</span>
            </Button>
          )}
          <Input
            ref={searchRef}
            size="sm"
            value={search}
            onChange={(value) => onSearchChange?.(value)}
            placeholder="Search…"
            type="search"
            className="min-w-0 flex-1"
          />
          {!readOnly && (
            <>
              <SubtitleOffsetControls
                cues={cues}
                duration={duration}
                onOffset={loading || readError ? undefined : onOffset}
              />
              <SubtitleActions
                key={conversion?.key ?? stream?.index}
                embedded={encoding?.embedded}
                encoding={encoding?.value}
                onEncodingChange={loading ? undefined : encoding?.onChange}
                canConvert={conversion !== undefined}
                sourceFps={conversion?.sourceFps}
                mediaFps={conversion?.mediaFps}
                distributeDisabledReason={distributeDisabledReason}
                onDistribute={() => {
                  if (conversion) onDistribute?.(conversion.key);
                }}
                onConvert={
                  stream && onConvertRate
                    ? (from, to) => {
                        if (conversion) onConvertRate(conversion.key, from, to);
                      }
                    : undefined
                }
                onExport={canExport ? onExport : undefined}
                onFindReplace={canFindReplace ? openFindReplace : undefined}
                onRevert={canRevert && onRevert ? showRevert : undefined}
              />
              <RevertDialog />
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
      ) : !stream && cues.length === 0 && onAddCueAfter ? (
        <p className="flex-1 px-3 py-4 text-xs text-ink-soft">
          Select a text subtitle track in Streams to add cues.
        </p>
      ) : (
        <CueTable
          items={visibleItems}
          overlapWarning={overlapWarning}
          multilingual={stream?.language === MERGED_SUBTITLE_LANGUAGE}
          selectedIndex={selectedIndex}
          selectedIndices={selectedIndices}
          revealRequest={cueRevealRequest}
          secondaryTrack={secondaryTrack}
          onSelectCue={onSelectCue}
          onAddCueAfter={readOnly ? undefined : onAddCueAfter}
          onRemoveCue={readOnly ? undefined : onRemoveCue}
        />
      )}
      {!readOnly && !readError && !loading && (
        <SubtitleDetails
          cueIdentity={cueIdentity}
          cue={selectedCue}
          textareaRef={textarea}
          highlight={findOpen ? selectedRange : undefined}
          onChange={(cue, editGroup) => {
            if (selectedIndex === undefined) return;
            onCueChange?.(selectedIndex, cue, editGroup);
          }}
        />
      )}
      {findOpen && (
        <SubtitleFindReplace
          key={`find-replace-${trackKey}`}
          cues={cues}
          order={orderedIndices}
          selectedIndex={selectedIndex}
          onSelect={(range) => {
            (onRevealCue ?? onSelectCue)?.(range.index);
            setTextRange({ ...range, trackKey });
          }}
          onSelectAll={onSelectMatchingCues}
          onClearHighlight={() => setTextRange(undefined)}
          onReplace={(updates, range) => {
            const element = textarea.current;
            setTextRange(
              range
                ? { ...range, trackKey }
                : element && selectedIndex !== undefined
                  ? {
                      trackKey,
                      index: selectedIndex,
                      start: element.selectionStart,
                      end: element.selectionEnd,
                    }
                  : undefined
            );
            onReplaceCueTexts?.(updates);
          }}
          onClose={() => {
            setFindTrack(undefined);
            setTextRange(undefined);
          }}
        />
      )}
    </Card>
  );
};
