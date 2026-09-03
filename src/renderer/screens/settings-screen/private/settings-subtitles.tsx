import type { FC } from 'react';

import {
  SettingsGroup,
  SettingsRow,
} from '@renderer/components/shared/settings-group';
import { Checkbox } from '@renderer/components/ui/checkbox';
import { useSetting } from '@renderer/state/settings';

/**
 * The Subtitles settings group: the overlapping-cue warning (see
 * `CueTable`'s `warnOverlaps` and AGENTS.md's merge-editing TODO for how
 * this policy evolves).
 *
 * @returns The rendered group.
 */
export const SettingsSubtitles: FC = () => {
  const [warnOverlappingCues, setWarnOverlappingCues] = useSetting(
    'warnOverlappingCues'
  );

  return (
    <SettingsGroup title="Subtitles">
      <SettingsRow
        label="Warn on overlapping cues"
        hint="tint overlaps red in the cue table"
      >
        <Checkbox
          checked={warnOverlappingCues}
          onChange={setWarnOverlappingCues}
        />
      </SettingsRow>
    </SettingsGroup>
  );
};
