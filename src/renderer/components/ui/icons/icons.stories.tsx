import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import type { FC } from 'react';

import { Input } from '@renderer/components/ui/input';

import * as icons from './index';

const meta = {
  title: 'ui/Icons',
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * Every icon component, discovered from the barrel's exports — a new icon
 * shows up here (and in the Gallery) just by being exported from `index.ts`.
 */
const entries = Object.entries(icons).filter(
  (entry): entry is [string, FC<icons.IconProps>] => entry[0].endsWith('Icon')
);

/** The Gallery's browser: a name filter over the full icon grid. */
const GalleryBrowser: FC = () => {
  const [query, setQuery] = useState('');
  const visible = entries.filter(([name]) =>
    name.toLowerCase().includes(query.trim().toLowerCase())
  );

  return (
    <div className="flex max-w-3xl flex-col gap-3">
      <Input
        type="search"
        size="sm"
        className="w-56"
        placeholder="Filter icons by name…"
        value={query}
        onChange={setQuery}
      />
      {visible.length === 0 ? (
        <p className="text-xs text-ink-soft">No icons match “{query}”.</p>
      ) : (
        <div className="grid grid-cols-4 gap-3">
          {visible.map(([name, Icon]) => (
            <div
              key={name}
              className="flex flex-col items-center gap-2 rounded-lg border border-line bg-panel p-3"
            >
              <Icon size={22} />
              <span className="text-center text-[11px] text-ink-soft">
                {name}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const Gallery: Story = {
  render: () => <GalleryBrowser />,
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
