import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import type { FC } from 'react';

import { useAppConstants } from '@renderer/shared/app-constants';

import { NumberInput } from './index';

const meta = {
  title: 'ui/NumberInput',
  component: NumberInput,
} satisfies Meta<typeof NumberInput>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Whole seconds between 1 and 60 — try `0`, `2.5`, or `99`. */
const BoundedExample: FC<{ commitOnBlur?: boolean }> = ({ commitOnBlur }) => {
  const [seconds, setSeconds] = useState(5);

  return (
    <div className="flex items-center gap-3">
      <NumberInput
        size="sm"
        className="w-16"
        value={seconds}
        onChange={setSeconds}
        commitOnBlur={commitOnBlur}
        min={1}
        max={60}
        step={1}
      />
      <span className="text-xs text-ink-soft">
        committed: {seconds} · accepts whole numbers 1–60; anything else marks
        the input invalid and is not committed · ↑/↓ step the grid, ⇧ by 10
        units
      </span>
    </div>
  );
};

export const Bounded: Story = {
  args: { value: 5, onChange: () => undefined },
  render: () => <BoundedExample />,
};

export const CommitOnBlur: Story = {
  args: { value: 5, onChange: () => undefined, commitOnBlur: true },
  render: () => <BoundedExample commitOnBlur />,
};

/** No bounds: any finite number commits, including negatives and decimals. */
const UnboundedExample: FC = () => {
  const [offset, setOffset] = useState(-0.5);
  const { cmdOrControlKeySymbol } = useAppConstants();

  return (
    <div className="flex items-center gap-3">
      <NumberInput
        size="sm"
        className="w-20"
        value={offset}
        onChange={setOffset}
      />
      <span className="text-xs text-ink-soft">
        committed: {offset} · ↑/↓ ±1 · ⇧ ±10 · ⌥ ±0.1 · {cmdOrControlKeySymbol}{' '}
        ±100
      </span>
    </div>
  );
};

export const Unbounded: Story = {
  args: { value: -0.5, onChange: () => undefined },
  render: () => <UnboundedExample />,
};
