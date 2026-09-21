import type { FC } from 'react';

import { Button } from '@renderer/components/ui/button';
import { Tooltip } from '@renderer/components/ui/tooltip';
import { useAppInfo } from '@renderer/state/app-info';
import { useLoadedMedia } from '@renderer/state/workspace';

/**
 * The empty state's dev-only "Load demo file" entry. The built-in demo
 * (fictional streams and cues over a real, looping clip — `loadDemoMedia` in
 * `state/workspace.ts`) is how the panels get data until the real probe
 * lands, and since the drop zone's click opens the OS picker (roadmap 5.9)
 * the demo needs its own way in. Shown only once `useAppInfo()` CONFIRMS
 * `isPackaged === false` (hidden while that resolves), exactly like the
 * Streams panel's "+ Add" — a real user never sees it, and `loadDemoMedia`
 * itself is a no-op for a packaged install as defense in depth. A SIBLING of
 * the drop zone, not a child: the zone is itself a `<button>`.
 *
 * @returns The entry, or `null` outside a development/unpacked run.
 */
export const WorkspaceDemoEntry: FC = () => {
  const info = useAppInfo();
  const { openDemoMedia } = useLoadedMedia();
  if (info?.isPackaged !== false) return null;

  return (
    <div className="flex justify-center pb-2">
      <Tooltip
        side="top"
        content={
          <span className="block w-64 whitespace-normal">
            Development only: loads the built-in demo file — fictional streams
            and subtitles over a short real clip — until real probe data exists.
          </span>
        }
      >
        <Button variant="ghost" size="sm" onClick={openDemoMedia}>
          Load demo file
        </Button>
      </Tooltip>
    </div>
  );
};
