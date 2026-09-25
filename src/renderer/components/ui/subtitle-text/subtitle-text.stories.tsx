import type { Meta, StoryObj } from '@storybook/react-vite';

import { SubtitleText } from './index';

const meta = {
  title: 'ui/SubtitleText',
  component: SubtitleText,
} satisfies Meta<typeof SubtitleText>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Plain: Story = {
  args: { text: 'Where are we?' },
};

export const Styled: Story = {
  args: {
    text: '<i>Quiet.</i> Someone\'s <b>coming</b>.\n<u>Run!</u> <font color="#ffcc00">Now!</font>',
  },
  render: (args) => (
    <p className="max-w-sm whitespace-pre-line text-sm">
      <SubtitleText {...args} />
    </p>
  ),
};

export const AssLeftovers: Story = {
  args: {
    text: '{\\an8}{\\i1}A sign at the top{\\i0} <c.yellow>and a WebVTT class</c>',
  },
};
