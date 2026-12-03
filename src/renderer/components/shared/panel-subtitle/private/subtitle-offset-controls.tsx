import { useEffect, useState, type FC, type MouseEvent } from 'react';

import { Button } from '@renderer/components/ui/button';
import { AddIcon, MinusIcon } from '@renderer/components/ui/icons';
import { Tooltip } from '@renderer/components/ui/tooltip';
import { useAppConstants } from '@renderer/shared/app-constants';
import type { SubtitleCue } from '@shared/media';
import type { Milliseconds } from '@shared/types';

const DEFAULT_STEP = { value: 100, label: '100 ms' };
const ALT_STEP = { value: 10, label: '10 ms' };
const SHIFT_STEP = { value: 1_000, label: '1 second' };
const COMMAND_OR_CONTROL_STEP = { value: 10_000, label: '10 seconds' };

function offsetStep(
  event: Pick<KeyboardEvent, 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>,
  isMac: boolean
) {
  if (isMac ? event.metaKey : event.ctrlKey) return COMMAND_OR_CONTROL_STEP;
  if (event.shiftKey) return SHIFT_STEP;
  if (event.altKey) return ALT_STEP;
  return DEFAULT_STEP;
}

/** Keeps modifier changes local to the offset buttons and their tooltips. */
export const SubtitleOffsetControls: FC<{
  cues: readonly SubtitleCue[];
  duration?: Milliseconds;
  onOffset?: (delta: Milliseconds) => void;
}> = ({ cues, duration, onOffset }) => {
  const { isMac } = useAppConstants();
  const [step, setStep] = useState(DEFAULT_STEP);
  useEffect(() => {
    const updateStep = (event: KeyboardEvent) =>
      setStep(offsetStep(event, isMac));
    const resetStep = () => setStep(DEFAULT_STEP);
    window.addEventListener('keydown', updateStep);
    window.addEventListener('keyup', updateStep);
    window.addEventListener('blur', resetStep);
    return () => {
      window.removeEventListener('keydown', updateStep);
      window.removeEventListener('keyup', updateStep);
      window.removeEventListener('blur', resetStep);
    };
  }, [isMac]);

  const canApplyOffset = (delta: Milliseconds): boolean =>
    !!onOffset &&
    cues.length > 0 &&
    (delta < 0
      ? cues.every((cue) => cue.start + delta >= 0)
      : !duration || cues.every((cue) => cue.end + delta <= duration));
  const applyOffset = (
    event: MouseEvent<HTMLButtonElement>,
    direction: -1 | 1
  ): void => {
    const delta = direction * offsetStep(event, isMac).value;
    if (canApplyOffset(delta)) onOffset?.(delta);
  };

  return (
    <div
      className="flex items-center gap-1.5"
      onMouseEnter={(event) => setStep(offsetStep(event, isMac))}
    >
      <span className="text-[11px] text-ink-soft">offset</span>
      <Tooltip content={`Move all cues ${step.label} earlier`}>
        <Button
          size="sm"
          square
          className="size-[23px]"
          ariaLabel="−"
          disabled={!canApplyOffset(-ALT_STEP.value)}
          onClick={(event) => applyOffset(event, -1)}
        >
          <MinusIcon size={13} className="shrink-0" />
        </Button>
      </Tooltip>
      <Tooltip content={`Move all cues ${step.label} later`}>
        <Button
          size="sm"
          square
          className="size-[23px]"
          ariaLabel="+"
          disabled={!canApplyOffset(ALT_STEP.value)}
          onClick={(event) => applyOffset(event, 1)}
        >
          <AddIcon size={13} className="shrink-0" />
        </Button>
      </Tooltip>
    </div>
  );
};
