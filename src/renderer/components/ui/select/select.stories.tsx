import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import type { FC } from 'react';

import { Select } from './index';

const meta = {
  title: 'ui/Select',
  component: Select,
} satisfies Meta<typeof Select>;

export default meta;
type Story = StoryObj<typeof meta>;

const AUDIO_TRACKS = [
  { value: 'a1', label: '#1 aac · jpn 5.1' },
  { value: 'a2', label: '#2 ac3 · eng 2.0' },
  { value: 'a3', label: '#3 (damaged)', disabled: true },
];

const InteractiveSelect: FC<{
  size?: 'sm' | 'md';
  placeholder?: string;
}> = ({ size, placeholder }) => {
  const [value, setValue] = useState<string | null>(
    placeholder === undefined ? 'a1' : null
  );
  return (
    <Select
      value={value}
      onChange={setValue}
      options={AUDIO_TRACKS}
      size={size}
      placeholder={placeholder}
    />
  );
};

export const Default: Story = {
  args: { value: 'a1', onChange: () => undefined, options: AUDIO_TRACKS },
  render: () => <InteractiveSelect />,
};

export const SmallWithPlaceholder: Story = {
  args: { value: null, onChange: () => undefined, options: AUDIO_TRACKS },
  render: () => <InteractiveSelect size="sm" placeholder="Subtitle overlay…" />,
};

export const Disabled: Story = {
  args: {
    value: 'a1',
    onChange: () => undefined,
    options: AUDIO_TRACKS,
    disabled: true,
  },
};
