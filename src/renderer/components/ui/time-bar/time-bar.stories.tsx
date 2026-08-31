import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import type { FC } from 'react';

import { formatTimecode } from '@shared/utils/format';

import { TimeBar } from './index';

const meta = {
  title: 'ui/TimeBar',
  component: TimeBar,
} satisfies Meta<typeof TimeBar>;

export default meta;
type Story = StoryObj<typeof meta>;

const DURATION = 1_452_400; // 00:24:12.400
const CURRENT = 261_000; // 00:04:21.000

const SeekableTimeBar: FC = () => {
  const [current, setCurrent] = useState(CURRENT);
  return (
    <div className="w-96">
      <TimeBar duration={DURATION} current={current} onSeek={setCurrent} />
      <p className="mt-2 font-mono text-xs text-ink-soft">
        {formatTimecode(current)} / {formatTimecode(DURATION)} — click or drag
        to seek
      </p>
    </div>
  );
};

export const Seekable: Story = {
  args: { duration: DURATION, current: CURRENT },
  render: () => <SeekableTimeBar />,
};

export const Disabled: Story = {
  args: { duration: DURATION, current: CURRENT, disabled: true },
  render: (args) => <TimeBar {...args} className="w-96" />,
};
