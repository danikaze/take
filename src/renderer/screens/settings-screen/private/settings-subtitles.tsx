import type { FC } from 'react';

import {
  SettingsGroup,
  SettingsRow,
} from '@renderer/components/shared/settings-group';
import { Checkbox } from '@renderer/components/ui/checkbox';
import { Select, type SelectOption } from '@renderer/components/ui/select';
import { TooltipIcon } from '@renderer/components/ui/tooltip-icon';
import { useSetting } from '@renderer/state/settings';
import type { TimelineLayout } from '@renderer/state/settings';

import { rowMatches } from './settings-section';
import type { SettingsSectionProps } from './settings-section';

/** Displayed text of the overlap-warning row. */
const WARN_OVERLAPS_ROW =
  'Warn on overlapping cues tint overlaps red in the cue table';

/** Displayed text of the timeline-layout row. */
const TIMELINE_LAYOUT_ROW =
  'Timeline layout 50/50 split Taller cues Cues over waveform';

/** The timeline-layout select's entries (values mirror {@link TimelineLayout}). */
const TIMELINE_LAYOUT_OPTIONS: SelectOption<TimelineLayout>[] = [
  { value: 'split', label: '50/50 split' },
  { value: 'cues', label: 'Taller cues' },
  { value: 'overlay', label: 'Cues over waveform' },
];

/**
 * The Subtitles settings group: the overlapping-cue warning (see
 * `CueTable`'s `warnOverlaps` and AGENTS.md's merge-editing TODO for how
 * this policy evolves) and the Timeline strip's layout (see
 * `TimelineLayout` in `components/shared/timeline`).
 *
 * @param props - {@link SettingsSectionProps}.
 * @returns The rendered group.
 */
export const SettingsSubtitles: FC<SettingsSectionProps> = ({ query }) => {
  const [warnOverlappingCues, setWarnOverlappingCues] = useSetting(
    'warnOverlappingCues'
  );
  const [timelineLayout, setTimelineLayout] = useSetting('timelineLayout');

  return (
    <SettingsGroup title="Subtitles">
      {rowMatches(query, SUBTITLES_SECTION, WARN_OVERLAPS_ROW) && (
        <SettingsRow
          label="Warn on overlapping cues"
          hint="tint overlaps red in the cue table"
        >
          <Checkbox
            checked={warnOverlappingCues}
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
    </SettingsGroup>
  );
};

/** The Subtitles section's registration (see `settings-section.ts`). */
export const SUBTITLES_SECTION = {
  id: 'subtitles',
  label: 'Subtitles',
  rows: [WARN_OVERLAPS_ROW, TIMELINE_LAYOUT_ROW],
  alsoMatches: ['captions', 'waveform'],
  View: SettingsSubtitles,
} as const;
