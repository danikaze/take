import type { Meta, StoryObj } from '@storybook/react-vite';

import { Code } from './index';

const meta = {
  title: 'ui/Code',
  component: Code,
} satisfies Meta<typeof Code>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Inline: Story = {
  args: { children: '-c copy' },
  render: () => (
    <p className="text-sm">
      Stream operations default to <Code>-c copy</Code> so they are lossless.
    </p>
  ),
};

export const CommandBlock: Story = {
  args: {
    block: true,
    children:
      'ffmpeg -i sample.mkv -i eng-forced.srt -map 0 -map -0:2 -map 1:0 -map 0:t -c copy sample.edited.mkv',
  },
};
