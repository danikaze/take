import { Button } from '../button';
import { FilterChip } from '../filter-chip';
import { VideoStreamIcon } from '../icons';
import { Tooltip } from './index';
import type { Meta, StoryObj } from '@storybook/react-vite';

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
