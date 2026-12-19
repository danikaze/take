import type { FC } from 'react';

import {
  SettingsGroup,
  SettingsRow,
} from '@renderer/components/shared/settings-group';
import { Checkbox } from '@renderer/components/ui/checkbox';
import { Select, type SelectOption } from '@renderer/components/ui/select';
import { TooltipIcon } from '@renderer/components/ui/tooltip-icon';
import { useSetting } from '@renderer/state/settings';
import type {
  TimelineLayout,
  WaveformChannelMode,
} from '@renderer/state/settings';
import type { OverlapWarning } from '@shared/api';

import { SettingNumberInput } from './setting-number-input';
import { rowMatches } from './settings-section';
import type { SettingsSectionProps } from './settings-section';

const ENCODING_LABEL = 'Convert added subtitles to UTF-8';
const ENCODING_ROW = ENCODING_LABEL + ' encoding charset BOM';

/** Displayed text of the overlap-warning row. */
const WARN_OVERLAPS_ROW =
  'Warn on overlapping cues Never Only within the same language Always';

/** Displayed text of the timeline-layout row. */
const TIMELINE_LAYOUT_ROW =
  'Timeline layout 50/50 split Taller cues Cues over waveform';
const SNAP_CUES_ROW = 'Snap cues';
const CUE_SNAP_THRESHOLD_ROW = 'Cue snap threshold milliseconds';
const LINK_CUE_EDGES_ROW = 'Link cue edges';
const CUE_LINK_THRESHOLD_ROW = 'Cue link threshold milliseconds';

/** Displayed text of the waveform row. */
const WAVEFORM_ROW = 'Waveform Stereo when available Mono';

/** Displayed text of the waveform normalization row. */
const NORMALIZE_WAVEFORM_ROW = 'Normalize waveform';

/** The cue overlap warning's selectable modes. */
const OVERLAP_OPTIONS: SelectOption<OverlapWarning>[] = [
  { value: 'never', label: 'Never' },
  { value: 'same-language', label: 'Only within the same language' },
  { value: 'always', label: 'Always' },
];

/** The waveform select's entries (values mirror {@link WaveformChannelMode}). */
const WAVEFORM_OPTIONS: SelectOption<WaveformChannelMode>[] = [
  { value: 'stereo', label: 'Stereo when available' },
  { value: 'mono', label: 'Mono' },
];

/** The timeline-layout select's entries (values mirror {@link TimelineLayout}). */
const TIMELINE_LAYOUT_OPTIONS: SelectOption<TimelineLayout>[] = [
  { value: 'split', label: '50/50 split' },
  { value: 'cues', label: 'Taller cues' },
  { value: 'overlay', label: 'Cues over waveform' },
];

/**
 * The Subtitles settings group: cue overlap warnings, Timeline layout and waveform.
 *
 * @param props - {@link SettingsSectionProps}.
 * @returns The rendered group.
 */
export const SettingsSubtitles: FC<SettingsSectionProps> = ({ query }) => {
  const [convertToUtf8, setConvertToUtf8] = useSetting(
    'convertAddedSubtitlesToUtf8'
  );
  const [warnOverlappingCues, setWarnOverlappingCues] = useSetting(
    'warnOverlappingCues'
  );
  const [timelineLayout, setTimelineLayout] = useSetting('timelineLayout');
  const [snapCues, setSnapCues] = useSetting('snapTimelineCues');
  const [linkCueEdges, setLinkCueEdges] = useSetting('linkTimelineCueEdges');
  const [waveformChannels, setWaveformChannels] =
    useSetting('waveformChannels');
  const [normalizeWaveform, setNormalizeWaveform] =
    useSetting('normalizeWaveform');

  return (
    <SettingsGroup title="Subtitles">
      {rowMatches(query, SUBTITLES_SECTION, ENCODING_ROW) && (
        <SettingsRow
          label={
            <>
              {ENCODING_LABEL}{' '}
              <TooltipIcon align="start">
                Detect the encoding of new text subtitles and convert them to
                UTF-8 without a BOM. Original files stay unchanged.
              </TooltipIcon>
            </>
          }
        >
          <Checkbox
            ariaLabel={ENCODING_LABEL}
            checked={convertToUtf8}
            onChange={setConvertToUtf8}
          />
        </SettingsRow>
      )}
      {rowMatches(query, SUBTITLES_SECTION, WARN_OVERLAPS_ROW) && (
        <SettingsRow
          label={
            <>
              Warn on overlapping cues{' '}
              <TooltipIcon align="start">
                Tint overlaps red in the cue table
              </TooltipIcon>
            </>
          }
        >
          <Select
            aria-label="Warn on overlapping cues"
            size="sm"
            options={OVERLAP_OPTIONS}
            value={warnOverlappingCues}
            onChange={setWarnOverlappingCues}
          />
        </SettingsRow>
      )}
      {rowMatches(query, SUBTITLES_SECTION, TIMELINE_LAYOUT_ROW) && (
        <SettingsRow
          label={
            <>
              Timeline layout{' '}
              <TooltipIcon align="start">
                How the timeline splits its height between the waveform and the
                cue blocks
              </TooltipIcon>
            </>
          }
        >
          <Select
            size="sm"
            options={TIMELINE_LAYOUT_OPTIONS}
            value={timelineLayout}
            onChange={setTimelineLayout}
          />
        </SettingsRow>
      )}
      {rowMatches(query, SUBTITLES_SECTION, SNAP_CUES_ROW) && (
        <SettingsRow
          label={
            <>
              {SNAP_CUES_ROW}{' '}
              <TooltipIcon align="start">
                Keep neighboring cues close together or align edges across
                tracks when you move or resize a cue.
              </TooltipIcon>
            </>
          }
        >
          <Checkbox
            ariaLabel={SNAP_CUES_ROW}
            checked={snapCues}
            onChange={setSnapCues}
          />
        </SettingsRow>
      )}
      {rowMatches(query, SUBTITLES_SECTION, CUE_SNAP_THRESHOLD_ROW) && (
        <SettingsRow
          label={
            <>
              Cue snap threshold{' '}
              <TooltipIcon align="start">
                How close a dragged edge must get to a neighboring edge to snap.
                The default is 100 ms.
              </TooltipIcon>
            </>
          }
          hint="milliseconds"
        >
          <SettingNumberInput setting="cueSnapThreshold" min={1} step={1} />
        </SettingsRow>
      )}
      {rowMatches(query, SUBTITLES_SECTION, LINK_CUE_EDGES_ROW) && (
        <SettingsRow
          label={
            <>
              {LINK_CUE_EDGES_ROW}{' '}
              <TooltipIcon align="start">
                Resize two neighboring cues together by dragging either facing
                edge. The gap between them stays the same.
              </TooltipIcon>
            </>
          }
        >
          <Checkbox
            ariaLabel={LINK_CUE_EDGES_ROW}
            checked={linkCueEdges}
            onChange={setLinkCueEdges}
          />
        </SettingsRow>
      )}
      {rowMatches(query, SUBTITLES_SECTION, CUE_LINK_THRESHOLD_ROW) && (
        <SettingsRow
          label={
            <>
              Cue link threshold{' '}
              <TooltipIcon align="start">
                The largest gap that lets two cue edges link when you start
                resizing. The default is 1,000 ms.
              </TooltipIcon>
            </>
          }
          hint="milliseconds"
        >
          <SettingNumberInput setting="cueLinkThreshold" min={1} step={1} />
        </SettingsRow>
      )}
      {rowMatches(query, SUBTITLES_SECTION, WAVEFORM_ROW) && (
        <SettingsRow
          label={
            <>
              Waveform{' '}
              <TooltipIcon align="start">
                Stereo draws the left channel up and the right channel down;
                mono folds every track into one envelope, which can be easier to
                read when syncing subtitles
              </TooltipIcon>
            </>
          }
        >
          <Select
            size="sm"
            options={WAVEFORM_OPTIONS}
            value={waveformChannels}
            onChange={setWaveformChannels}
          />
        </SettingsRow>
      )}
      {rowMatches(query, SUBTITLES_SECTION, NORMALIZE_WAVEFORM_ROW) && (
        <SettingsRow
          label={
            <>
              Normalize waveform{' '}
              <TooltipIcon align="start">
                Make the waveform easier to see by using the full height of the
                Timeline, even when the audio is quiet.
              </TooltipIcon>
            </>
          }
        >
          <Checkbox
            ariaLabel="Normalize waveform"
            checked={normalizeWaveform}
            onChange={setNormalizeWaveform}
          />
        </SettingsRow>
      )}
    </SettingsGroup>
  );
};

/** The Subtitles section's registration (see `settings-section.ts`). */
export const SUBTITLES_SECTION = {
  id: 'subtitles',
  label: 'Subtitles',
  rows: [
    ENCODING_ROW,
    WARN_OVERLAPS_ROW,
    TIMELINE_LAYOUT_ROW,
    SNAP_CUES_ROW,
    CUE_SNAP_THRESHOLD_ROW,
    LINK_CUE_EDGES_ROW,
    CUE_LINK_THRESHOLD_ROW,
    WAVEFORM_ROW,
    NORMALIZE_WAVEFORM_ROW,
  ],
  alsoMatches: ['captions', 'audio', 'channels'],
  View: SettingsSubtitles,
} as const;
