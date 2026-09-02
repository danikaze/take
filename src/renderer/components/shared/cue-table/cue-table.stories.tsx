import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import type { FC } from 'react';

import type { SubtitleCue } from '@renderer/shared/media';

import { CueTable, type CueTableItem } from './index';

const meta = {
  title: 'shared/CueTable',
  component: CueTable,
} satisfies Meta<typeof CueTable>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Turns a plain cue list into full-list-indexed table rows. */
const toItems = (cues: readonly SubtitleCue[]): readonly CueTableItem[] =>
  cues.map((cue, index) => ({ index, cue }));

/** The wireframe's sample cues (times in milliseconds). */
const SAMPLE_ITEMS = toItems([
  { start: 252_300, end: 254_100, text: 'I told you not to open that door.' },
  { start: 255_000, end: 257_650, text: 'Why not? There is nothing here.' },
  { start: 258_200, end: 261_000, text: 'That is exactly the problem.' },
  { start: 262_400, end: 264_900, text: '(distant footsteps)' },
  { start: 266_100, end: 269_000, text: 'We should leave. Now.' },
  { start: 270_500, end: 273_200, text: 'Wait — do you hear that?' },
  { start: 275_000, end: 278_700, text: 'It is coming from the basement.' },
]);

const InteractiveTable: FC = () => {
  const [selected, setSelected] = useState<number>();
  return (
    <div className="h-64 max-w-2xl border border-line bg-panel">
      <CueTable
        items={SAMPLE_ITEMS}
        selectedIndex={selected}
        onSelectCue={setSelected}
      />
    </div>
  );
};

export const Interactive: Story = {
  args: { items: SAMPLE_ITEMS },
  render: () => <InteractiveTable />,
};

export const OverlapWarning: Story = {
  args: {
    items: toItems([
      { start: 10_000, end: 12_500, text: 'First cue.' },
      { start: 12_200, end: 14_000, text: 'Overlaps the previous one.' },
      { start: 15_000, end: 17_000, text: 'Back to normal.' },
    ]),
    warnOverlaps: true,
  },
  render: (args) => (
    <div className="max-w-2xl border border-line bg-panel">
      <CueTable {...args} />
    </div>
  ),
};

export const FilteredKeepsNumbering: Story = {
  args: {
    // Rows 3 and 7 of the full list — numbering and selection stay stable.
    items: SAMPLE_ITEMS.filter(({ cue }) => cue.text.includes('t d')),
    selectedIndex: 2,
  },
  render: (args) => (
    <div className="max-w-2xl border border-line bg-panel">
      <CueTable {...args} />
    </div>
  ),
};
