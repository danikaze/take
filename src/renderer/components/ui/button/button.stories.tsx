import type { Meta, StoryObj } from '@storybook/react-vite';

import { ExtractIcon, RemoveIcon } from '@renderer/components/ui/icons';

import { Button } from './index';

const meta = {
  title: 'ui/Button',
  component: Button,
} satisfies Meta<typeof Button>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Primary: Story = {
  args: { variant: 'primary', children: 'Run now' },
};

export const Secondary: Story = { args: { children: 'Open media…' } };

export const Danger: Story = {
  args: { variant: 'danger', children: 'Discard all' },
};

export const Ghost: Story = { args: { variant: 'ghost', children: 'Cancel' } };

export const SmallDisabled: Story = {
  args: {
    variant: 'primary',
    size: 'sm',
    disabled: true,
    children: 'Stage addition',
  },
};

export const SquareIconButtons: Story = {
  args: {
    size: 'sm',
    square: true,
    children: <ExtractIcon size={13} title="Extract to file" />,
  },
  render: () => (
    <div className="flex items-center gap-2">
      <Button size="sm" square>
        <ExtractIcon size={13} title="Extract to file" />
      </Button>
      <Button variant="danger" size="sm" square>
        <RemoveIcon size={13} title="Stage removal" />
      </Button>
      <Button square>
        <ExtractIcon title="Extract to file" />
      </Button>
    </div>
  ),
};

export const AllVariants: Story = {
  args: { children: 'Run now' },
  render: () => (
    <div className="flex items-center gap-2">
      <Button variant="primary">Run now</Button>
      <Button>Open media…</Button>
      <Button variant="danger">Discard</Button>
      <Button variant="ghost">Cancel</Button>
      <Button variant="primary" size="sm">
        Extract
      </Button>
      <Button size="sm">Review…</Button>
    </div>
  ),
};
