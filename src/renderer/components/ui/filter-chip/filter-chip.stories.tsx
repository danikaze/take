import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import type { FC } from 'react';

import {
  AudioStreamIcon,
  SubtitleStreamIcon,
  VideoStreamIcon,
} from '@renderer/components/ui/icons';

import { FilterChip } from './index';

const meta = {
  title: 'ui/FilterChip',
  component: FilterChip,
} satisfies Meta<typeof FilterChip>;

export default meta;
type Story = StoryObj<typeof meta>;

const StreamFilters: FC = () => {
  const [filter, setFilter] = useState('all');
  return (
    <div className="flex gap-1.5">
      <FilterChip selected={filter === 'all'} onClick={() => setFilter('all')}>
        All
      </FilterChip>
      <FilterChip
        selected={filter === 'video'}
        onClick={() => setFilter('video')}
      >
        <VideoStreamIcon size={14} />
      </FilterChip>
      <FilterChip
        selected={filter === 'audio'}
        onClick={() => setFilter('audio')}
      >
        <AudioStreamIcon size={14} />
      </FilterChip>
      <FilterChip
        selected={filter === 'subtitle'}
        onClick={() => setFilter('subtitle')}
      >
        <SubtitleStreamIcon size={14} />
      </FilterChip>
    </div>
  );
};

export const StreamTypeFilters: Story = {
  args: { children: 'All' },
  render: () => <StreamFilters />,
};
