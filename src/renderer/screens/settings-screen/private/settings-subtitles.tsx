import type { FC } from 'react';

import {
  SettingsGroup,
  SettingsRow,
} from '@renderer/components/shared/settings-group';
import { Checkbox } from '@renderer/components/ui/checkbox';
import { useSetting } from '@renderer/state/settings';

import { rowMatches } from './settings-section';
import type { SettingsSectionProps } from './settings-section';

/** Displayed text of the overlap-warning row. */
const WARN_OVERLAPS_ROW =
  'Warn on overlapping cues tint overlaps red in the cue table';

/**
 * The Subtitles settings group: the overlapping-cue warning (see
 * `CueTable`'s `warnOverlaps` and AGENTS.md's merge-editing TODO for how
 * this policy evolves).
 *
 * @param props - {@link SettingsSectionProps}.
 * @returns The rendered group.
 */
export const SettingsSubtitles: FC<SettingsSectionProps> = ({ query }) => {
  const [warnOverlappingCues, setWarnOverlappingCues] = useSetting(
    'warnOverlappingCues'
  );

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
    </SettingsGroup>
  );
};

/** The Subtitles section's registration (see `settings-section.ts`). */
export const SUBTITLES_SECTION = {
  id: 'subtitles',
  label: 'Subtitles',
  rows: [WARN_OVERLAPS_ROW],
  alsoMatches: ['captions'],
  View: SettingsSubtitles,
} as const;
