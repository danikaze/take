import { Textarea } from './index';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import type { FC } from 'react';

const meta = {
  title: 'ui/Textarea',
  component: Textarea,
} satisfies Meta<typeof Textarea>;

export default meta;
type Story = StoryObj<typeof meta>;

const CueEditor: FC = () => {
  const [value, setValue] = useState('That is exactly the problem.');
  return (
    <Textarea value={value} onChange={setValue} className="w-80" rows={4} />
  );
};

export const CueText: Story = {
  args: { value: '', onChange: () => undefined },
  render: () => <CueEditor />,
};
