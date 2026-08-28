import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import type { FC } from 'react';

import { RadioButton, RadioGroup } from './index';

const meta = {
  title: 'ui/RadioButton',
  component: RadioButton,
} satisfies Meta<typeof RadioButton>;

export default meta;
type Story = StoryObj<typeof meta>;

const ThemeChoice: FC = () => {
  const [value, setValue] = useState('light');
  return (
    <RadioGroup value={value} onChange={setValue}>
      <RadioButton value="light" label="Light" />
      <RadioButton value="dark" label="Dark" />
      <RadioButton value="system" label="System" disabled />
    </RadioGroup>
  );
};

export const Group: Story = {
  args: { value: 'light', label: 'Light' },
  render: () => <ThemeChoice />,
};
