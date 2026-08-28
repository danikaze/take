import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import type { FC } from 'react';

import { TimeBar } from './index';

const meta = {
  title: 'ui/TimeBar',
  component: TimeBar,
} satisfies Meta<typeof TimeBar>;

export default meta;
type Story = StoryObj<typeof meta>;

const DURATION_MS = 24 * 60 * 1000 + 12_400;

function formatMs(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  const seconds = Math.floor((ms % 60_000) / 1000);
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

const SeekableTimeBar: FC = () => {
  const [currentMs, setCurrentMs] = useState(261_000);
  return (
    <div className="w-96">
      <TimeBar
        durationMs={DURATION_MS}
        currentMs={currentMs}
        onSeek={setCurrentMs}
      />
      <p className="mt-2 font-mono text-xs text-ink-soft">
        {formatMs(currentMs)} / {formatMs(DURATION_MS)} — click or drag to seek
      </p>
    </div>
  );
};

export const Seekable: Story = {
  args: { durationMs: DURATION_MS, currentMs: 261_000 },
  render: () => <SeekableTimeBar />,
};

export const Disabled: Story = {
  args: { durationMs: DURATION_MS, currentMs: 261_000, disabled: true },
  render: (args) => <TimeBar {...args} className="w-96" />,
};
