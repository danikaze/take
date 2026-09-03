import type { Meta, StoryObj } from '@storybook/react-vite';

import { Kbd } from '@renderer/components/ui/kbd';

import { TooltipIcon } from './index';

const meta = {
  title: 'ui/TooltipIcon',
  component: TooltipIcon,
} satisfies Meta<typeof TooltipIcon>;

export default meta;
type Story = StoryObj<typeof meta>;

export const InLabel: Story = {
  args: { children: null },
  render: () => (
    <div className="p-10 text-xs text-ink-soft">
      Short jump{' '}
      <TooltipIcon>
        <Kbd>‹</Kbd> <Kbd>›</Kbd> buttons, or <Kbd>←</Kbd>/<Kbd>→</Kbd>
      </TooltipIcon>
    </div>
  ),
};

export const BelowTrigger: Story = {
  args: { children: null },
  render: () => (
    <div className="p-10 text-sm text-ink">
      Output location{' '}
      <TooltipIcon side="bottom">
        The source file is never overwritten
      </TooltipIcon>
    </div>
  ),
};
