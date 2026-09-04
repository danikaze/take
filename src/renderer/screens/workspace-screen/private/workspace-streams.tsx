import type { FC } from 'react';

import { PanelStreams } from '@renderer/components/shared/panel-streams';
import { useAppInfo } from '@renderer/state/app-info';
import { useStreamsPanel } from '@renderer/state/workspace';

/**
 * The Streams panel, wired: `PanelStreams` fed by the workspace's stream
 * rows (pristine streams + staged marks derived from the active jobs) and
 * the staging actions. `onEditStream` is deliberately not wired: metadata
 * editing arrives with its action (roadmap step 6), and an omitted callback
 * hides the row action — `onAddStream` follows the SAME hidden-until-ready
 * pattern for a different reason: it stages a FABRICATED external file
 * (`stageAddStream` has no real file picker until step 5, and — unlike the
 * per-row remove/extract actions — isn't naturally blocked by an empty
 * stream list), so it's hidden for a packaged install exactly like
 * `loadDemoMedia`/the Jobs screen's mock seed (AGENTS.md roadmap
 * 3.13/3.14/3.15) — shown only once `useAppInfo()` CONFIRMS
 * `isPackaged === false` (defaults to hidden while that's still resolving,
 * not shown).
 *
 * @returns The wired Streams panel.
 */
export const WorkspaceStreams: FC = () => {
  const panel = useStreamsPanel();
  const info = useAppInfo();

  return (
    <PanelStreams
      items={panel.items}
      filter={panel.filter}
      selectedIndex={panel.selectedIndex}
      onFilterChange={panel.setFilter}
      onSelectStream={panel.selectStream}
      onAddStream={
        info?.isPackaged === false ? panel.stageAddStream : undefined
      }
      onExtractStream={panel.extractStream}
      onRemoveStream={panel.stageRemoveStream}
    />
  );
};
