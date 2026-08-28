import type { Meta, StoryObj } from '@storybook/react-vite';

import { Spinner } from './index';

const meta = {
  title: 'ui/Spinner',
  component: Spinner,
} satisfies Meta<typeof Spinner>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Sizes: Story = {
  render: () => (
    <div className="flex items-center gap-4">
      <Spinner size={14} />
      <Spinner />
      <Spinner size={28} />
      <span className="inline-flex items-center gap-2 text-sm text-ink-soft">
        <Spinner size={14} /> analyzing streams…
      </span>
    </div>
  ),
};
