import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import type { FC } from 'react';

import { Checkbox } from './index';

const meta = {
  title: 'ui/Checkbox',
  component: Checkbox,
} satisfies Meta<typeof Checkbox>;

export default meta;
type Story = StoryObj<typeof meta>;

const InteractiveCheckbox: FC<{ label?: string }> = ({ label }) => {
  const [checked, setChecked] = useState(true);
  return <Checkbox checked={checked} onChange={setChecked} label={label} />;
};

export const WithLabel: Story = {
  args: { checked: true, onChange: () => undefined, label: 'Follow playback' },
  render: () => <InteractiveCheckbox label="Follow playback" />,
};

export const Bare: Story = {
  args: { checked: true, onChange: () => undefined },
  render: () => <InteractiveCheckbox />,
};

export const Disabled: Story = {
  args: {
    checked: true,
    onChange: () => undefined,
    label: 'Keep job logs',
    disabled: true,
  },
};
