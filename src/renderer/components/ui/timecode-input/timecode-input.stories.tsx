import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import type { FC } from 'react';

import { useAppConstants } from '@renderer/shared/app-constants';
import { formatTimecode } from '@shared/utils/format';

import { TimecodeInput } from './index';

const meta = {
  title: 'ui/TimecodeInput',
  component: TimecodeInput,
} satisfies Meta<typeof TimecodeInput>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * Unbounded: type loose shapes (`4:21`, `21,3`, `90`) — valid drafts commit
 * on every keystroke — and step with `↑`/`↓`: the unit UNDER THE CARET moves
 * (`⇧` ×10, `⌥` ×0.1, `⌘`/`Ctrl` ×100) while the caret stays put.
 */
const SteppingExample: FC = () => {
  const [time, setTime] = useState(261_300);
  const { cmdOrControlKeySymbol } = useAppConstants();

  return (
    <div className="flex items-center gap-3">
      <TimecodeInput
        size="sm"
        className="w-26"
        value={time}
        onChange={setTime}
      />
      <span className="text-xs text-ink-soft">
        committed: {time}ms ({formatTimecode(time)}) · ↑/↓ step the unit under
        the caret · ⇧ ×10 · ⌥ ×0.1 · {cmdOrControlKeySymbol} ×100 · loose drafts
        like `4:21` or `21,3` are accepted
      </span>
    </div>
  );
};

export const Stepping: Story = {
  args: { value: 261_300, onChange: () => undefined },
  render: () => <SteppingExample />,
};

/**
 * A bounded pair, wired like a range editor: the start can't pass the end
 * and vice versa — out-of-bounds or unparseable text marks the input invalid
 * and is not committed, and `↑`/`↓` clamp into the bounds.
 */
const RangeExample: FC = () => {
  const [start, setStart] = useState(12_400);
  const [end, setEnd] = useState(15_100);

  return (
    <div className="flex items-center gap-3">
      <TimecodeInput
        size="sm"
        className="w-26"
        value={start}
        onChange={setStart}
        max={end}
      />
      <span className="text-xs text-ink-soft">→</span>
      <TimecodeInput
        size="sm"
        className="w-26"
        value={end}
        onChange={setEnd}
        min={start}
      />
      <span className="text-xs text-ink-soft">
        start ≤ end, enforced per input via min/max
      </span>
    </div>
  );
};

export const Range: Story = {
  args: { value: 12_400, onChange: () => undefined },
  render: () => <RangeExample />,
};

export const Disabled: Story = {
  args: { value: 3_723_056, onChange: () => undefined, disabled: true },
  render: (args) => <TimecodeInput {...args} size="sm" className="w-26" />,
};
