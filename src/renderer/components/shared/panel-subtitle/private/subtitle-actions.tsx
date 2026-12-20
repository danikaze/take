import { useState, type FC, type ReactNode } from 'react';

import { ActionMenu } from '@renderer/components/ui/action-menu';
import { Button } from '@renderer/components/ui/button';
import { Dialog } from '@renderer/components/ui/dialog';
import {
  ExtractIcon,
  FrameRateIcon,
  RetryIcon,
  SearchIcon,
  SubtitleStreamIcon,
} from '@renderer/components/ui/icons';
import { Input } from '@renderer/components/ui/input';
import { Select } from '@renderer/components/ui/select';
import { Tooltip } from '@renderer/components/ui/tooltip';
import {
  SUBTITLE_ENCODINGS,
  type SubtitleEncodingChoice,
} from '@shared/media/subtitle-encodings';

const COMMON_RATES = [24_000 / 1001, 24, 25, 30_000 / 1001, 30];
const CUSTOM_RATE = 'custom';

const DisabledActionTooltip: FC<{ reason?: string; children: ReactNode }> = ({
  reason,
  children,
}) =>
  reason ? (
    <Tooltip
      content={reason}
      align="end"
      className="[&>button]:pointer-events-none"
      focusable
    >
      {children}
    </Tooltip>
  ) : (
    children
  );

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

export const SubtitleActions: FC<{
  encoding?: SubtitleEncodingChoice;
  embedded?: boolean;
  onEncodingChange?: (
    value: SubtitleEncodingChoice
  ) => void | Promise<string | undefined>;
  sourceFps?: number;
  mediaFps?: number;
  canConvert: boolean;
  distributeDisabledReason?: string;
  onDistribute: () => void;
  onConvert?: (sourceFps: number, targetFps: number) => void;
  onExport?: (start: boolean) => void;
  onFindReplace?: () => void;
  onRevert?: () => void;
}> = ({
  encoding,
  embedded,
  onEncodingChange,
  sourceFps,
  mediaFps,
  canConvert,
  distributeDisabledReason,
  onDistribute,
  onConvert,
  onExport,
  onFindReplace,
  onRevert,
}) => {
  const [decoding, setDecoding] = useState(false);
  const [encodingError, setEncodingError] = useState<string>();
  const [pendingEncoding, setPendingEncoding] = useState<
    SubtitleEncodingChoice | undefined
  >();
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState<string | null>(null);
  const [to, setTo] = useState<string | null>(null);
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const fromRate = selectedRate(from, customFrom);
  const toRate = selectedRate(to, customTo);
  const convertDisabledReason =
    from === null || to === null
      ? 'Select a From and To frame rate.'
      : fromRate === undefined || toRate === undefined
        ? 'Enter a custom frame rate greater than 0 and less than 1000.'
        : fromRate === toRate
          ? 'Choose different From and To frame rates.'
          : undefined;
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
      <ActionMenu
        label="More subtitle actions"
        items={[
          ...(encoding
            ? [
                {
                  label: 'Open with encoding',
                  icon: <SubtitleStreamIcon size={15} />,
                  disabled: !onEncodingChange,
                  onClick: () => {
                    setEncodingError(undefined);
                    setPendingEncoding(encoding);
                  },
                },
              ]
            : []),
          ...(onConvert
            ? [
                {
                  label: 'Convert fps',
                  icon: <FrameRateIcon size={15} />,
                  disabled: !canConvert,
                  onClick: () => {
                    setFrom(source === undefined ? null : String(source));
                    setTo(target === undefined ? null : String(target));
                    setCustomFrom('');
                    setCustomTo('');
                    setOpen(true);
                  },
                },
              ]
            : []),
          {
            label: 'Find and replace',
            icon: <SearchIcon size={15} />,
            disabled: !onFindReplace,
            onClick: () => onFindReplace?.(),
          },
          {
            label: 'Export subtitle cues',
            icon: <ExtractIcon size={15} />,
            disabled: !onExport,
            onClick: (event) => onExport?.(event.ctrlKey),
          },
          {
            label: 'Revert subtitle edits',
            icon: <RetryIcon size={15} className="-scale-x-100" />,
            disabled: !onRevert,
            onClick: () => onRevert?.(),
          },
        ]}
      />
      <Dialog
        open={pendingEncoding !== undefined && !!onEncodingChange}
        onClose={() => {
          if (!decoding) setPendingEncoding(undefined);
        }}
        title="Open with encoding"
        size="sm"
      >
        <div className="flex items-center gap-3 text-sm">
          <span>Encoding:</span>
          <Select<SubtitleEncodingChoice>
            aria-label="Encoding"
            className="min-w-0 flex-1"
            value={pendingEncoding ?? null}
            disabled={decoding}
            options={
              embedded
                ? [
                    { value: 'original', label: 'Original track' },
                    ...SUBTITLE_ENCODINGS,
                  ]
                : SUBTITLE_ENCODINGS
            }
            onChange={(value) => {
              setEncodingError(undefined);
              setPendingEncoding(value);
            }}
          />
        </div>
        {embedded && (
          <p className="mt-2 text-xs text-ink-soft">
            Changes replace this track in the edited copy.
          </p>
        )}
        {encodingError && (
          <p role="alert" className="mt-2 text-xs text-danger">
            {encodingError}
          </p>
        )}
        <div className="mt-4 flex justify-end gap-2">
          <Button
            disabled={decoding}
            onClick={() => setPendingEncoding(undefined)}
          >
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={decoding}
            onClick={async () => {
              if (!pendingEncoding) return;
              setDecoding(true);
              try {
                const error = await onEncodingChange?.(pendingEncoding);
                if (error) setEncodingError(error);
                else setPendingEncoding(undefined);
              } catch {
                setEncodingError('Could not reopen this subtitle track.');
              } finally {
                setDecoding(false);
              }
            }}
          >
            {decoding ? 'Reading…' : 'Accept'}
          </Button>
        </div>
      </Dialog>
      <Dialog
        open={open && canConvert && !!onConvert}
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
          <DisabledActionTooltip reason={convertDisabledReason}>
            <Button
              variant="primary"
              disabled={convertDisabledReason !== undefined}
              onClick={() => {
                if (fromRate === undefined || toRate === undefined) return;
                onConvert?.(fromRate, toRate);
                close();
              }}
            >
              Convert
            </Button>
          </DisabledActionTooltip>
        </div>
        <section className="mt-4 border-t border-line pt-4">
          <h3 className="mb-1 text-sm font-semibold">Distribute cues</h3>
          <p className="text-sm text-ink-soft">
            Select at least three cues in the Subtitles panel or Timeline. The
            first and last selected cues anchor the distribution. Their start
            times set the spacing and duration of the other selected cues.
            Adjust the anchors before distributing to change the spacing.
          </p>
          <svg
            viewBox="0 0 340 76"
            className="mt-2 block w-full"
            role="img"
            aria-label="Before and after cue distribution. Two highlighted anchors move closer together, compressing the three cues between them. One cue on each side stays in place."
          >
            <g className="fill-ink-soft" fontSize="11">
              <text x="0" y="20">
                Before
              </text>
              <text x="0" y="48">
                After
              </text>
              <text x="70" y="71">
                Anchors
              </text>
            </g>
            <path d="M55 21h275M55 49h275" className="stroke-line" />
            <path
              d="M91 22 113 38M273 22 249 38"
              className="stroke-accent"
              strokeDasharray="2 3"
              fill="none"
            />
            <g className="fill-accent">
              <rect x="91" y="10" width="20" height="12" rx="2" />
              <rect x="273" y="10" width="20" height="12" rx="2" />
              <rect x="113" y="38" width="20" height="12" rx="2" />
              <rect x="249" y="38" width="20" height="12" rx="2" />
              <rect x="55" y="63" width="9" height="9" rx="2" />
            </g>
            <g className="fill-ink-soft" opacity="0.75">
              <rect x="55" y="10" width="17" height="12" rx="2" />
              <rect x="55" y="38" width="17" height="12" rx="2" />
              <rect x="132" y="10" width="16" height="12" rx="2" />
              <rect x="165" y="10" width="20" height="12" rx="2" />
              <rect x="220" y="10" width="18" height="12" rx="2" />
              <rect x="144" y="38" width="12" height="12" rx="2" />
              <rect x="168" y="38" width="15" height="12" rx="2" />
              <rect x="209" y="38" width="13" height="12" rx="2" />
              <rect x="309" y="10" width="17" height="12" rx="2" />
              <rect x="309" y="38" width="17" height="12" rx="2" />
            </g>
          </svg>
          <div className="mt-4 flex justify-end gap-2">
            <Button onClick={close}>Cancel</Button>
            <DisabledActionTooltip reason={distributeDisabledReason}>
              <Button
                variant="primary"
                disabled={distributeDisabledReason !== undefined}
                onClick={() => {
                  onDistribute();
                  close();
                }}
              >
                Distribute
              </Button>
            </DisabledActionTooltip>
          </div>
        </section>
      </Dialog>
    </>
  );
};
