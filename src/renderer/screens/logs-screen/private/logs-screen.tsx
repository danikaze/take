import type { FC } from 'react';

import { LogLevelIcon } from '@renderer/components/shared/log-level-icon';
import { LogList } from '@renderer/components/shared/log-list';
import { Button } from '@renderer/components/ui/button';
import { Checkbox } from '@renderer/components/ui/checkbox';
import { EmptyState } from '@renderer/components/ui/empty-state';
import { LogsIcon, ShowInFolderIcon } from '@renderer/components/ui/icons';
import { Input } from '@renderer/components/ui/input';
import {
  useFilteredLogEntries,
  useHasLogEntries,
  useLogFilter,
  useLogLevelCounts,
  useLogsActions,
} from '@renderer/state/logs';
import { LOG_LEVEL_LABELS } from '@shared/constants';
import { LOG_LEVELS } from '@shared/logs';

/**
 * The Logs screen: the APPLICATION log of this launch (roadmap 7) — what
 * main and the renderer logged, every level, whatever the log file's own
 * level setting says — newest at the bottom, following new entries like a
 * terminal. Two filters narrow it: a text the message must contain, and a
 * checkbox per level (its icon, and how many entries of that level match
 * the text). The filter survives switching screens (`state/logs.ts`).
 * "Show logs folder" opens the folder of the log files. A run's ffmpeg
 * output is NOT here — it stays on its run card on the Jobs screen.
 *
 * @returns The rendered Logs screen.
 */
export const LogsScreen: FC = () => {
  const entries = useFilteredLogEntries();
  const hasEntries = useHasLogEntries();
  const counts = useLogLevelCounts();
  const { filter, setText, setLevelShown } = useLogFilter();
  const { showLogsFolder } = useLogsActions();

  return (
    <section className="flex h-full min-h-0 flex-col p-4">
      <header className="mb-3 flex items-center gap-2">
        <h1 className="text-lg font-semibold text-ink">Logs</h1>
        <span className="grow" />
        <Button size="sm" onClick={showLogsFolder}>
          <ShowInFolderIcon size={13} />
          Show logs folder
        </Button>
      </header>
      <div className="mb-2.5 flex flex-wrap items-center gap-x-4 gap-y-2">
        <Input
          type="search"
          size="sm"
          placeholder="Filter log entries…"
          value={filter.text}
          onChange={setText}
          className="w-64"
        />
        {LOG_LEVELS.map((level) => (
          <Checkbox
            key={level}
            checked={filter.levels[level]}
            onChange={(shown) => setLevelShown(level, shown)}
            label={
              <>
                <LogLevelIcon level={level} />
                {LOG_LEVEL_LABELS[level]}{' '}
                <span className="text-xs text-ink-soft tabular-nums">
                  {counts[level]}
                </span>
              </>
            }
          />
        ))}
      </div>
      <LogList
        entries={entries}
        className="min-h-0 grow"
        empty={
          <EmptyState
            icon={<LogsIcon size={26} />}
            title={hasEntries ? 'No log entries match' : 'Nothing logged yet'}
            description={
              hasEntries
                ? 'Change the text or check more levels to see more entries.'
                : 'What the app does — runs started or failed, files opened, errors — shows up here as it happens.'
            }
          />
        }
      />
    </section>
  );
};
