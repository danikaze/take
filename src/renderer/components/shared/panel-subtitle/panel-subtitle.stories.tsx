import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import type { FC } from 'react';

import type { SubtitleCue } from '@shared/media';

import { PanelSubtitle } from './index';

const meta = {
  title: 'shared/PanelSubtitle',
  component: PanelSubtitle,
} satisfies Meta<typeof PanelSubtitle>;

export default meta;
type Story = StoryObj<typeof meta>;

const STREAM = {
  index: 4,
  type: 'subtitle',
  codec: 'srt',
  language: 'eng',
  cueCount: 7,
} as const;

/** The wireframe's sample cues (times in milliseconds). */
const SAMPLE_CUES: readonly SubtitleCue[] = [
  { start: 252_300, end: 254_100, text: 'I told you not to open that door.' },
  { start: 255_000, end: 257_650, text: 'Why not? There is nothing here.' },
  { start: 258_200, end: 261_000, text: 'That is exactly the problem.' },
  { start: 262_400, end: 264_900, text: '(distant footsteps)' },
  { start: 266_100, end: 269_000, text: 'We should leave. Now.' },
  { start: 270_500, end: 273_200, text: 'Wait — do you hear that?' },
  { start: 275_000, end: 278_700, text: 'It is coming from the basement.' },
];

/**
 * The sample cues cycled into a longer list, so the cue table SCROLLS while
 * the details strip stays pinned below it.
 */
const MANY_CUES: readonly SubtitleCue[] = Array.from({ length: 6 }).flatMap(
  (_, cycle) =>
    SAMPLE_CUES.map((cue) => ({
      ...cue,
      start: cue.start + cycle * 30_000,
      end: cue.end + cycle * 30_000,
    }))
);

const InteractivePanel: FC = () => {
  const [cues, setCues] = useState(MANY_CUES);
  const [selected, setSelected] = useState<number | undefined>(2);
  const [search, setSearch] = useState('');

  return (
    <div className="grid h-96 max-w-3xl">
      <PanelSubtitle
        stream={STREAM}
        cues={cues}
        selectedIndex={selected}
        search={search}
        onSearchChange={setSearch}
        onSelectCue={setSelected}
        onCueChange={(index, cue) =>
          setCues((current) => current.map((c, i) => (i === index ? cue : c)))
        }
        onOffset={(delta) =>
          setCues((current) =>
            current.map((cue) => ({
              ...cue,
              start: cue.start + delta,
              end: cue.end + delta,
            }))
          )
        }
        onExport={() => undefined}
        onSaveAsStream={() => undefined}
      />
    </div>
  );
};

export const Interactive: Story = {
  args: { cues: SAMPLE_CUES },
  render: () => <InteractivePanel />,
};

export const NothingSelected: Story = {
  args: { stream: STREAM, cues: SAMPLE_CUES },
  render: (args) => (
    <div className="grid h-80 max-w-3xl">
      <PanelSubtitle {...args} />
    </div>
  ),
};

/** The stream's cues are still being read (right after a real file opens). */
export const ReadingCues: Story = {
  args: { stream: STREAM, cues: [], loading: true },
};

/** The cue read failed. */
export const ReadFailed: Story = {
  args: { stream: STREAM, cues: [], readError: 'unreadable' },
};
