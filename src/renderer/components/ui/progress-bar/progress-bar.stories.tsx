import type { Meta, StoryObj } from '@storybook/react-vite';

import { ProgressBar } from './index';

const meta = {
  title: 'ui/ProgressBar',
  component: ProgressBar,
} satisfies Meta<typeof ProgressBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Running: Story = {
  args: { value: 62 },
  render: (args) => <ProgressBar {...args} className="w-72" />,
};

export const Indeterminate: Story = {
  args: { indeterminate: true },
  render: (args) => <ProgressBar {...args} className="w-72" />,
};
