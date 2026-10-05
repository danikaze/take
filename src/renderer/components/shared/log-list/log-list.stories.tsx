import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState } from 'react';
import type { FC } from 'react';

import { EmptyState } from '@renderer/components/ui/empty-state';
import { LOG_LEVELS } from '@shared/logs';
import type { LogEntry } from '@shared/logs';

import { LogList } from './index';

const meta = {
  title: 'shared/LogList',
  component: LogList,
} satisfies Meta<typeof LogList>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A fixed start, so the times read the same on every render. */
const START = new Date(2026, 9, 5, 14, 3, 27, 120).getTime();

const ENTRIES: LogEntry[] = [
  {
    index: 0,
    time: START,
    level: 'info',
    source: 'main',
    message:
      'Starting version 0.1.0 (Electron 43.4.1, darwin-arm64, unpackaged)',
  },
  {
    index: 1,
    time: START + 85,
    level: 'info',
    source: 'main',
    message: 'ffmpeg 9.0.1 resolved (detected): /opt/homebrew/bin/ffmpeg',
  },
  {
    index: 2,
    time: START + 90,
    level: 'warn',
    source: 'main',
    message: 'ffprobe: no path is configured and none was detected',
  },
  {
    index: 3,
    time: START + 4210,
    level: 'debug',
    source: 'main',
    message:
      'Run 0b1c starting (/opt/homebrew/bin/ffmpeg): ffmpeg -n -i /media/sample.mkv -map 0:4 -c:s srt /media/sample.eng.srt',
  },
  {
    index: 4,
    time: START + 5120,
    level: 'error',
    source: 'main',
    message:
      'Run 0b1c failed after 0.91s (output-exists): /media/sample.eng.srt already exists',
  },
  {
    index: 5,
    time: START + 9876,
    level: 'error',
    source: 'renderer',
    message:
      'Uncaught error: TypeError: Cannot read properties of undefined (reading "index")\n    at selectStream (workspace.ts:412:18)\n    at onClick (panel-streams.tsx:88:9)',
  },
];

export const Entries: Story = {
  args: { entries: ENTRIES, className: 'h-72' },
};

export const Empty: Story = {
  args: {
    entries: [],
    empty: <EmptyState title="No log entries match" />,
  },
};

/**
 * Appends an entry every half second: the list follows while scrolled to
 * the bottom, and stays put once scrolled up.
 */
const LiveLogList: FC = () => {
  const [entries, setEntries] = useState<LogEntry[]>(ENTRIES);
  useEffect(() => {
    const timer = setInterval(() => {
      setEntries((current) => {
        const index = current.length;
        return [
          ...current,
          {
            index,
            time: START + index * 500,
            level: LOG_LEVELS[index % LOG_LEVELS.length] ?? 'info',
            source: 'main',
            message: `Entry number ${index}`,
          },
        ];
      });
    }, 500);
    return () => clearInterval(timer);
  }, []);
  return <LogList entries={entries} className="h-72" />;
};

export const Live: Story = {
  args: { entries: ENTRIES },
  render: () => <LiveLogList />,
};
