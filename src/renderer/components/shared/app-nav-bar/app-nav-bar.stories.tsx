import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import type { FC } from 'react';

import { AppNavBar, type AppNavBarScreen } from './index';

const meta = {
  title: 'shared/AppNavBar',
  component: AppNavBar,
  argTypes: {
    jobsCount: { control: { type: 'number', min: 0 } },
  },
} satisfies Meta<typeof AppNavBar>;

export default meta;
type Story = StoryObj<typeof meta>;

const InteractiveNavBar: FC<{ jobsCount?: number }> = ({ jobsCount }) => {
  const [active, setActive] = useState<AppNavBarScreen>('workspace');
  return (
    <div className="flex h-80 border border-line">
      <AppNavBar
        activeScreen={active}
        onNavigate={setActive}
        jobsCount={jobsCount}
      />
      <div className="flex-1 bg-app p-4 text-sm text-ink-soft">
        active screen: <code>{active}</code>
      </div>
    </div>
  );
};

export const Interactive: Story = {
  args: {
    activeScreen: 'workspace',
    onNavigate: () => undefined,
    jobsCount: 3,
  },
  argTypes: {
    // The story manages the active screen itself (that's what makes it
    // interactive) — hide the controls that would silently do nothing.
    activeScreen: { control: false },
    onNavigate: { control: false },
  },
  render: (args) => <InteractiveNavBar jobsCount={args.jobsCount} />,
};
