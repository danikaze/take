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

export const EscapesClippingParent: Story = {
  args: { content: '', children: null },
  render: () => (
    <div className="p-16">
      {/* overflow-hidden + isolate would clip/cover a bubble positioned
          inside the trigger's own hierarchy (the pre-portal bug: row-action
          tooltips rendered behind the streams panel's header). The bubble
          must render COMPLETE, above this box's border. */}
      <div className="isolate flex h-12 max-w-md items-center gap-3 overflow-hidden rounded-lg border border-line bg-panel px-3">
        <span className="text-xs text-ink-soft">
          overflow-hidden, isolated parent
        </span>
        <Tooltip content="Body-level portal — this parent can neither clip nor cover me">
          <Button size="sm">Hover me</Button>
        </Tooltip>
      </div>
    </div>
  ),
};

/** Every side × align combination, so each arrow position can be tested. */
const PLACEMENTS = [
  { side: 'top', align: 'start' },
  { side: 'top', align: 'center' },
  { side: 'top', align: 'end' },
  { side: 'bottom', align: 'start' },
  { side: 'bottom', align: 'center' },
  { side: 'bottom', align: 'end' },
] as const;

export const Alignment: Story = {
  args: { content: '', children: null },
  render: () => (
    <div className="grid max-w-2xl grid-cols-3 justify-items-center gap-x-10 gap-y-16 p-24">
      {PLACEMENTS.map(({ side, align }) => (
        <Tooltip
          key={`${side}-${align}`}
          content={`side ${side} · align ${align}`}
          side={side}
          align={align}
        >
          <Button size="sm">
            {side}-{align}
          </Button>
        </Tooltip>
      ))}
    </div>
  ),
};

/**
 * A long explanation wraps at the bubble's max width (`max-w-xs`) instead of
 * running across the screen; the short one next to it stays on one line.
 */
export const LongContent: Story = {
  args: { content: '', children: null },
  render: () => (
    <div className="flex gap-6 p-10 pt-40">
      <Tooltip
        align="start"
        content="When the video player can't decode the audio track, it can be converted into a temporary audio stream that the preview can play."
      >
        <Button size="sm">Long</Button>
      </Tooltip>
      <Tooltip content="Video streams">
        <Button size="sm">Short</Button>
      </Tooltip>
    </div>
  ),
};
