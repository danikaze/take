import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import type { FC } from 'react';

import { Input } from './index';

const meta = {
  title: 'ui/Input',
  component: Input,
} satisfies Meta<typeof Input>;

export default meta;
type Story = StoryObj<typeof meta>;

const InteractiveInput: FC<
  Omit<Parameters<typeof Input>[0], 'value' | 'onChange'> & {
    initial?: string;
  }
> = (props) => {
  const { initial = '', ...rest } = props;
  const [value, setValue] = useState(initial);
  return <Input {...rest} value={value} onChange={setValue} />;
};

export const Default: Story = {
  args: { value: '', onChange: () => undefined },
  render: () => <InteractiveInput placeholder="Search text…" />,
};

export const MonoTimecode: Story = {
  args: { value: '', onChange: () => undefined },
  render: () => <InteractiveInput mono size="sm" initial="00:04:12.300" />,
};

export const Invalid: Story = {
  args: { value: '', onChange: () => undefined },
  render: () => <InteractiveInput mono invalid initial="00:xx:12" />,
};

export const Disabled: Story = {
  args: {
    value: '/custom/path/ffmpeg',
    onChange: () => undefined,
    disabled: true,
  },
};
