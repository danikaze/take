import type { Meta, StoryObj } from '@storybook/react-vite';

import { Badge } from './index';

const meta = {
  title: 'ui/Badge',
  component: Badge,
} satisfies Meta<typeof Badge>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Counts: Story = {
  args: { count: 3 },
  render: () => (
    <div className="flex items-center gap-3">
      <Badge count={1} />
      <Badge count={12} />
      <Badge count={120} />
      <span className="text-xs text-ink-soft">count=0 renders nothing:</span>
      <Badge count={0} />
    </div>
  ),
};
