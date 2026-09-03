import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import type { FC } from 'react';

import { Checkbox } from '@renderer/components/ui/checkbox';
import { Input } from '@renderer/components/ui/input';
import { Kbd } from '@renderer/components/ui/kbd';
import { Select } from '@renderer/components/ui/select';
import { TooltipIcon } from '@renderer/components/ui/tooltip-icon';

import { SettingsGroup, SettingsRow } from './index';

const meta = {
  title: 'shared/SettingsGroup',
  component: SettingsGroup,
} satisfies Meta<typeof SettingsGroup>;

export default meta;
type Story = StoryObj<typeof meta>;

const PlaybackSection: FC = () => {
  const [shortJump, setShortJump] = useState('5');
  const [longJump, setLongJump] = useState('30');
  const [pauseOnEdit, setPauseOnEdit] = useState(true);
  const [maxJobs, setMaxJobs] = useState<string | null>('2');

  return (
    <div className="flex max-w-xl flex-col gap-4">
      <SettingsGroup title="Playback">
        <SettingsRow
          label={
            <>
              Short jump{' '}
              <TooltipIcon align="start">
                <Kbd>←</Kbd>/<Kbd>→</Kbd>
              </TooltipIcon>
            </>
          }
          hint="seconds"
        >
          <Input
            size="sm"
            className="w-16"
            value={shortJump}
            onChange={setShortJump}
          />
        </SettingsRow>
        <SettingsRow
          label={
            <>
              Long jump{' '}
              <TooltipIcon align="start">
                <Kbd>Shift</Kbd>+<Kbd>←</Kbd>/<Kbd>→</Kbd>
              </TooltipIcon>
            </>
          }
          hint="seconds"
        >
          <Input
            size="sm"
            className="w-16"
            value={longJump}
            onChange={setLongJump}
          />
        </SettingsRow>
        <SettingsRow
          label="Pause while editing a cue"
          hint="auto-pause when the textarea gets focus"
        >
          <Checkbox checked={pauseOnEdit} onChange={setPauseOnEdit} />
        </SettingsRow>
      </SettingsGroup>
      <SettingsGroup title="Advanced">
        <SettingsRow label="Max parallel jobs">
          <Select
            size="sm"
            value={maxJobs}
            onChange={setMaxJobs}
            options={[
              { value: '1', label: '1 (queue everything)' },
              { value: '2', label: '2' },
              { value: '4', label: '4' },
            ]}
          />
        </SettingsRow>
      </SettingsGroup>
    </div>
  );
};

export const PlaybackAndAdvanced: Story = {
  args: { title: 'Playback', children: null },
  render: () => <PlaybackSection />,
};
