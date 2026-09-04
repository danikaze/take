import type { FC } from 'react';

import {
  SettingsGroup,
  SettingsRow,
} from '@renderer/components/shared/settings-group';
import { Kbd } from '@renderer/components/ui/kbd';
import { TooltipIcon } from '@renderer/components/ui/tooltip-icon';
import { MIN_JUMP_SPAN } from '@shared/api';

import { SettingNumberInput } from './setting-number-input';
import { rowMatches } from './settings-section';
import type { SettingsSectionProps } from './settings-section';

/** Displayed text of the short-jump row. */
const SHORT_JUMP_ROW = 'Short jump seconds';

/** Displayed text of the long-jump row. */
const LONG_JUMP_ROW = 'Long jump seconds';

/**
 * The Playback settings group: the transport's short and long jump spans
 * (seconds, at least `MIN_JUMP_SPAN` — the same bound the settings store
 * validates on write; decimals allowed, and `⌥`+`↑`/`↓` fine-tunes by
 * 0.1s).
 *
 * @param props - {@link SettingsSectionProps}.
 * @returns The rendered group.
 */
export const SettingsPlayback: FC<SettingsSectionProps> = ({ query }) => {
  return (
    <SettingsGroup title="Playback">
      {rowMatches(query, PLAYBACK_SECTION, SHORT_JUMP_ROW) && (
        <SettingsRow
          label={
            <>
              Short jump{' '}
              <TooltipIcon align="start">
                <Kbd>←</Kbd>/<Kbd>→</Kbd>
              </TooltipIcon>
            </>
          }
          hint="seconds"
        >
          <SettingNumberInput setting="shortJumpSpan" min={MIN_JUMP_SPAN} />
        </SettingsRow>
      )}
      {rowMatches(query, PLAYBACK_SECTION, LONG_JUMP_ROW) && (
        <SettingsRow
          label={
            <>
              Long jump{' '}
              <TooltipIcon align="start">
                <Kbd>Shift</Kbd>+<Kbd>←</Kbd>/<Kbd>→</Kbd>
              </TooltipIcon>
            </>
          }
          hint="seconds"
        >
          <SettingNumberInput setting="longJumpSpan" min={MIN_JUMP_SPAN} />
        </SettingsRow>
      )}
    </SettingsGroup>
  );
};

/** The Playback section's registration (see `settings-section.ts`). */
export const PLAYBACK_SECTION = {
  id: 'playback',
  label: 'Playback',
  rows: [SHORT_JUMP_ROW, LONG_JUMP_ROW],
  alsoMatches: ['seek', 'skip', 'arrows', 'transport'],
  View: SettingsPlayback,
} as const;
