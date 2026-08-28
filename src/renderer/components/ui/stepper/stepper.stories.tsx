import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import type { FC } from 'react';

import { Stepper } from './index';

const meta = {
  title: 'ui/Stepper',
  component: Stepper,
} satisfies Meta<typeof Stepper>;

export default meta;
type Story = StoryObj<typeof meta>;

const OffsetStepper: FC = () => {
  const [value, setValue] = useState(0);
  return (
    <Stepper
      value={value}
      onChange={setValue}
      step={100}
      format={(v) => `${v > 0 ? '+' : ''}${v} ms`}
      decrementTitle="-100 ms"
      incrementTitle="+100 ms"
    />
  );
};

export const SubtitleOffset: Story = {
  args: { value: 0, onChange: () => undefined },
  render: () => <OffsetStepper />,
};

export const Bounded: Story = {
  args: { value: 2, onChange: () => undefined, min: 1, max: 4 },
};
