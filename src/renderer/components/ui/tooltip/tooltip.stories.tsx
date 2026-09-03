import type { Meta, StoryObj } from '@storybook/react-vite';

import { Button } from '@renderer/components/ui/button';
import { FilterChip } from '@renderer/components/ui/filter-chip';
import { VideoStreamIcon } from '@renderer/components/ui/icons';

import { Tooltip } from './index';

const meta = {
  title: 'ui/Tooltip',
  component: Tooltip,
} satisfies Meta<typeof Tooltip>;

export default meta;
type Story = StoryObj<typeof meta>;

export const OnButton: Story = {
  args: { content: '', children: null },
  render: () => (
    <div className="p-10">
      <Tooltip content="Runs as a background job — the source file is untouched">
        <Button size="sm">Extract</Button>
      </Tooltip>
    </div>
  ),
};

export const OnFilterChip: Story = {
  args: { content: '', children: null },
  render: () => (
    <div className="p-10">
      <Tooltip content="Video streams" side="bottom">
        <FilterChip selected>
          <VideoStreamIcon size={14} />
        </FilterChip>
      </Tooltip>
    </div>
  ),
};

export const AlignedStart: Story = {
  args: { content: '', children: null },
  render: () => (
    <div className="p-10">
      <Tooltip
        content="A start-aligned bubble grows rightward — it can't clip against a container edge on its left"
        align="start"
      >
        <Button size="sm">Near a left edge</Button>
      </Tooltip>
    </div>
  ),
};
