import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import type { FC } from 'react';

import type { SubtitleCue } from '@renderer/components/shared/cue-table';

import { Timeline } from './index';

const meta = {
  title: 'shared/Timeline',
  component: Timeline,
} satisfies Meta<typeof Timeline>;

export default meta;
type Story = StoryObj<typeof meta>;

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

const InteractiveTimeline: FC = () => {
  const [selected, setSelected] = useState<number | undefined>(2);
  const [windowDuration, setWindowDuration] = useState(30_000);
  return (
    <div className="max-w-3xl">
      <Timeline
        cues={SAMPLE_CUES}
        windowStart={250_000}
        windowDuration={windowDuration}
        playhead={261_300}
        selectedIndex={selected}
        waveformLabel="audio #1 (jpn)"
        onSelectCue={setSelected}
        onZoomIn={() =>
          setWindowDuration((span) => Math.max(10_000, span - 10_000))
        }
        onZoomOut={() => setWindowDuration((span) => span + 10_000)}
      />
    </div>
  );
};

export const Interactive: Story = {
  args: { cues: SAMPLE_CUES, windowStart: 250_000, windowDuration: 30_000 },
  render: () => <InteractiveTimeline />,
};
