import type { Meta, StoryObj } from '@storybook/react-vite';

import { LOG_LEVEL_LABELS } from '@shared/constants';
import { LOG_LEVELS } from '@shared/logs';

import { LogLevelIcon } from './index';

const meta = {
  title: 'shared/LogLevelIcon',
  component: LogLevelIcon,
  argTypes: {
    level: { control: 'radio', options: LOG_LEVELS },
    size: { control: { type: 'number', min: 10, max: 48 } },
  },
} satisfies Meta<typeof LogLevelIcon>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {
  args: { level: 'warn', size: 22 },
};

export const AllLevels: Story = {
  args: { level: 'error' },
  render: () => (
    <ul className="flex flex-col gap-2 text-sm text-ink">
      {LOG_LEVELS.map((level) => (
        <li key={level} className="flex items-center gap-2">
          <LogLevelIcon level={level} size={18} />
          {LOG_LEVEL_LABELS[level]}
        </li>
      ))}
    </ul>
  ),
};
