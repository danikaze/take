import type { FC } from 'react';

import { PanelStreams } from '@renderer/components/shared/panel-streams';
import { useStreamsPanel } from '@renderer/state/workspace';

/**
 * The Streams panel, wired: `PanelStreams` fed by the workspace's stream
 * rows (pristine streams + staged marks derived from the active jobs) and
 * the staging actions. `onEditStream` is deliberately not wired: metadata
 * editing arrives with its action (roadmap step 6), and an omitted callback
 * hides the row action.
 *
 * @returns The wired Streams panel.
 */
export const WorkspaceStreams: FC = () => {
  const panel = useStreamsPanel();

  return (
    <PanelStreams
      items={panel.items}
      filter={panel.filter}
      selectedIndex={panel.selectedIndex}
      onFilterChange={panel.setFilter}
      onSelectStream={panel.selectStream}
      onAddStream={panel.stageAddStream}
      onExtractStream={panel.extractStream}
      onRemoveStream={panel.stageRemoveStream}
    />
  );
};
