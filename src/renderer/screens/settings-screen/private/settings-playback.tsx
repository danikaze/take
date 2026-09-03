import type { FC } from 'react';

import {
  SettingsGroup,
  SettingsRow,
} from '@renderer/components/shared/settings-group';
import { Kbd } from '@renderer/components/ui/kbd';
import { TooltipIcon } from '@renderer/components/ui/tooltip-icon';

import { SettingNumberInput } from './setting-number-input';

/**
 * The Playback settings group: the transport's short and long jump spans
 * (seconds, minimum 1 — decimals allowed, and `⌥`+`↑`/`↓` fine-tunes by
 * 0.1s).
 *
 * @returns The rendered group.
 */
export const SettingsPlayback: FC = () => {
  return (
    <SettingsGroup title="Playback">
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
        <SettingNumberInput setting="shortJumpSpan" min={1} />
      </SettingsRow>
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
        <SettingNumberInput setting="longJumpSpan" min={1} />
      </SettingsRow>
    </SettingsGroup>
  );
};
