import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import type { FC, ReactNode } from 'react';

import { InfoIcon } from '@renderer/components/ui/icons';

import { Checkbox } from './index';

const meta = {
  title: 'ui/Checkbox',
  component: Checkbox,
} satisfies Meta<typeof Checkbox>;

export default meta;
type Story = StoryObj<typeof meta>;

const InteractiveCheckbox: FC<{ label?: ReactNode }> = ({ label }) => {
  const [checked, setChecked] = useState(true);
  return <Checkbox checked={checked} onChange={setChecked} label={label} />;
};

export const WithLabel: Story = {
  args: { checked: true, onChange: () => undefined, label: 'Follow playback' },
  render: () => <InteractiveCheckbox label="Follow playback" />,
};

export const WithIconLabel: Story = {
  args: {
    checked: true,
    onChange: () => undefined,
    label: (
      <>
        <InfoIcon size={14} className="text-accent" />
        Info <span className="text-ink-soft">12</span>
      </>
    ),
  },
  render: (args) => <InteractiveCheckbox label={args.label} />,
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
