import { Button } from '../button';
import { FilterChip } from '../filter-chip';
import { Card } from './index';
import type { Meta, StoryObj } from '@storybook/react-vite';

const meta = {
  title: 'ui/Card',
  component: Card,
} satisfies Meta<typeof Card>;

export default meta;
type Story = StoryObj<typeof meta>;

export const PanelLike: Story = {
  args: { children: null },
  render: () => (
    <Card
      title="Streams"
      actions={
        <>
          <FilterChip selected>All</FilterChip>
          <FilterChip>V</FilterChip>
          <Button variant="primary" size="sm">
            + Add
          </Button>
        </>
      }
      className="max-w-md"
    >
      <p className="text-sm text-ink-soft">Panel body content…</p>
    </Card>
  ),
};

export const WithSubtitle: Story = {
  args: { children: null },
  render: () => (
    <Card
      title="Subtitles"
      subtitle="— stream #4 · srt · eng"
      className="max-w-md"
    >
      <p className="text-sm text-ink-soft">Cue table would live here.</p>
    </Card>
  ),
};

export const Plain: Story = {
  args: { children: null },
  render: () => (
    <Card className="max-w-md">
      <p className="text-sm">A headerless container.</p>
    </Card>
  ),
};
