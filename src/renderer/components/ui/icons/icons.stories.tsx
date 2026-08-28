import type { Meta, StoryObj } from '@storybook/react-vite';
import type { FC } from 'react';

import * as icons from './index';

const meta = {
  title: 'ui/Icons',
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const entries = Object.entries(icons).filter(
  (entry): entry is [string, FC<icons.IconProps>] => entry[0].endsWith('Icon')
);

export const Gallery: Story = {
  render: () => (
    <div className="grid max-w-3xl grid-cols-4 gap-3">
      {entries.map(([name, Icon]) => (
        <div
          key={name}
          className="flex flex-col items-center gap-2 rounded-lg border border-line bg-panel p-3"
        >
          <Icon size={22} />
          <span className="text-center text-[11px] text-ink-soft">{name}</span>
        </div>
      ))}
    </div>
  ),
};

export const Sizes: Story = {
  render: () => (
    <div className="flex items-end gap-4">
      {[14, 18, 24, 32].map((size) => (
        <div key={size} className="flex flex-col items-center gap-1">
          <icons.JobsIcon size={size} />
          <span className="text-[11px] text-ink-soft">{size}px</span>
        </div>
      ))}
    </div>
  ),
};

export const InheritsColor: Story = {
  render: () => (
    <div className="flex items-center gap-4">
      <span className="text-accent">
        <icons.RunJobIcon size={22} />
      </span>
      <span className="text-danger">
        <icons.DiscardIcon size={22} />
      </span>
      <span className="text-ink-soft">
        <icons.SettingsIcon size={22} />
      </span>
    </div>
  ),
};
