import type { Meta, StoryObj } from '@storybook/react-vite';

import { Kbd } from './index';

const meta = {
  title: 'ui/Kbd',
  component: Kbd,
} satisfies Meta<typeof Kbd>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SingleKey: Story = {
  args: { children: '←' },
};

export const Combo: Story = {
  args: { children: 'Shift' },
  render: () => (
    <p className="text-sm">
      Press <Kbd>Shift</Kbd>+<Kbd>←</Kbd> to jump back further.
    </p>
  ),
};

export const InSettingsLabel: Story = {
  args: { children: '←' },
  render: () => (
    <p className="text-xs text-ink-soft">
      Short jump (<Kbd>‹</Kbd> <Kbd>›</Kbd>, <Kbd>←</Kbd>/<Kbd>→</Kbd>)
    </p>
  ),
};
