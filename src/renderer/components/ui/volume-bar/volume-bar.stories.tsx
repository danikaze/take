import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import type { FC } from 'react';

import { VolumeIcon } from '@renderer/components/ui/icons';

import { VolumeBar } from './index';

const meta = {
  title: 'ui/VolumeBar',
  component: VolumeBar,
} satisfies Meta<typeof VolumeBar>;

export default meta;
type Story = StoryObj<typeof meta>;

const TransportVolume: FC = () => {
  const [value, setValue] = useState(60);
  return (
    <div className="flex items-center gap-2 text-ink-soft">
      <VolumeIcon size={16} />
      <VolumeBar value={value} onChange={setValue} />
      <span className="w-8 text-xs">{value}%</span>
    </div>
  );
};

export const InTransport: Story = {
  args: { value: 60, onChange: () => undefined },
  render: () => <TransportVolume />,
};
