import { useState, type FC } from 'react';

import { Button } from '@renderer/components/ui/button';
import { Dialog } from '@renderer/components/ui/dialog';
import { FrameRateIcon } from '@renderer/components/ui/icons';
import { Input } from '@renderer/components/ui/input';
import { Select } from '@renderer/components/ui/select';
import { Tooltip } from '@renderer/components/ui/tooltip';

const COMMON_RATES = [24_000 / 1001, 24, 25, 30_000 / 1001, 30];
const CUSTOM_RATE = 'custom';

function selectedRate(
  selection: string | null,
  custom: string
): number | undefined {
  if (selection !== CUSTOM_RATE)
    return selection === null ? undefined : Number(selection);
  const rate = Number(custom);
  return rate > 0 && rate < 1000 ? rate : undefined;
}

function selectableRate(fps: number | undefined): number | undefined {
  if (fps === undefined || !Number.isFinite(fps) || fps <= 0) return undefined;
  // OpenSubtitles can round fractional NTSC rates to two places.
  return COMMON_RATES.find((rate) => Math.abs(rate - fps) <= 0.005) ?? fps;
}

export const SubtitleConvertFps: FC<{
  sourceFps?: number;
  mediaFps?: number;
  enabled: boolean;
  onConvert: (sourceFps: number, targetFps: number) => void;
}> = ({ sourceFps, mediaFps, enabled, onConvert }) => {
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState<string | null>(null);
  const [to, setTo] = useState<string | null>(null);
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const fromRate = selectedRate(from, customFrom);
  const toRate = selectedRate(to, customTo);
  const source = selectableRate(sourceFps);
  const target = selectableRate(mediaFps);
  const rates = new Set(COMMON_RATES);
  if (source !== undefined) rates.add(source);
  if (target !== undefined) rates.add(target);
  const options = [...rates]
    .toSorted((a, b) => a - b)
    .map((rate) => ({
      value: String(rate),
      label: `${Number(rate.toFixed(3))} fps`,
    }));
  options.push({ value: CUSTOM_RATE, label: 'Custom' });
  const close = () => setOpen(false);

  return (
    <>
      <Tooltip content="Convert fps">
        <Button
          size="sm"
          square
          className="size-[23px]"
          ariaLabel="Convert fps"
          disabled={!enabled}
          onClick={() => {
            setFrom(source === undefined ? null : String(source));
            setTo(target === undefined ? null : String(target));
            setCustomFrom('');
            setCustomTo('');
            setOpen(true);
          }}
        >
          <FrameRateIcon size={15} />
        </Button>
      </Tooltip>
      <Dialog
        open={open && enabled}
        onClose={close}
        title="Convert fps"
        size="sm"
      >
        <div className="grid grid-cols-2 items-start gap-3">
          {[
            {
              label: 'From',
              value: from,
              setValue: setFrom,
              custom: customFrom,
              setCustom: setCustomFrom,
              rate: fromRate,
            },
            {
              label: 'To',
              value: to,
              setValue: setTo,
              custom: customTo,
              setCustom: setCustomTo,
              rate: toRate,
            },
          ].map(({ label, value, setValue, custom, setCustom, rate }) => (
            <div key={label} className="flex min-w-0 flex-col gap-1 text-sm">
              <span>{label}</span>
              <Select
                aria-label={label}
                value={value}
                onChange={setValue}
                options={options}
              />
              {value === CUSTOM_RATE && (
                <label className="flex flex-col gap-1">
                  <span className="sr-only">{label} custom FPS</span>
                  <Input
                    value={custom}
                    placeholder="Enter FPS"
                    maxLength={12}
                    invalid={custom !== '' && rate === undefined}
                    onChange={(text) => {
                      if (/^\d*\.?\d*$/.test(text)) setCustom(text);
                    }}
                  />
                  {custom !== '' && rate === undefined && (
                    <span className="text-xs text-danger">
                      Enter a rate greater than 0 and less than 1000.
                    </span>
                  )}
                </label>
              )}
            </div>
          ))}
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button onClick={close}>Cancel</Button>
          <Button
            variant="primary"
            disabled={
              fromRate === undefined ||
              toRate === undefined ||
              fromRate === toRate
            }
            onClick={() => {
              if (fromRate === undefined || toRate === undefined) return;
              onConvert(fromRate, toRate);
              close();
            }}
          >
            Convert
          </Button>
        </div>
      </Dialog>
    </>
  );
};
