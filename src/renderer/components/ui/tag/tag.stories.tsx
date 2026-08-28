import type { Meta, StoryObj } from '@storybook/react-vite';

import { Tag, type TagVariant } from './index';

const meta = {
  title: 'ui/Tag',
  component: Tag,
} satisfies Meta<typeof Tag>;

export default meta;
type Story = StoryObj<typeof meta>;

const STREAM_VARIANTS: TagVariant[] = [
  'video',
  'audio',
  'subtitle',
  'attachment',
  'neutral',
];
const STATUS_VARIANTS: TagVariant[] = [
  'pending',
  'queued',
  'running',
  'done',
  'failed',
];

export const StreamTypes: Story = {
  args: { children: 'video' },
  render: () => (
    <div className="flex gap-2">
      {STREAM_VARIANTS.map((variant) => (
        <Tag key={variant} variant={variant}>
          {variant}
        </Tag>
      ))}
    </div>
  ),
};

export const JobStatuses: Story = {
  args: { children: 'done' },
  render: () => (
    <div className="flex gap-2">
      {STATUS_VARIANTS.map((variant) => (
        <Tag key={variant} variant={variant}>
          {variant}
        </Tag>
      ))}
    </div>
  ),
};
