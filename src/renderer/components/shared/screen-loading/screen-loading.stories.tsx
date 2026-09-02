import type { Meta, StoryObj } from '@storybook/react-vite';

import { ScreenLoading } from './index';

const meta = {
  title: 'shared/ScreenLoading',
  component: ScreenLoading,
} satisfies Meta<typeof ScreenLoading>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  // The component fills its parent's height, so give it one to fill.
  render: () => (
    <div className="h-96">
      <ScreenLoading />
    </div>
  ),
};
