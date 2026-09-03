import type { FC } from 'react';

import { NumberInput } from '@renderer/components/ui/number-input';
import type { NumberInputProps } from '@renderer/components/ui/number-input';
import { useSetting } from '@renderer/state/settings';
import type { AppSettings } from '@renderer/state/settings';

/** The setting keys whose value is a plain number (editable via text input). */
type NumericSettingKey = {
  [K in keyof AppSettings]: AppSettings[K] extends number ? K : never;
}[keyof AppSettings];

/** Props for {@link SettingNumberInput}. */
export type SettingNumberInputProps = {
  /** The numeric setting this input edits. */
  setting: NumericSettingKey;
  /** Smallest accepted value, inclusive. Unbounded when omitted. */
  min?: NumberInputProps['min'];
  /** Largest accepted value, inclusive. Unbounded when omitted. */
  max?: NumberInputProps['max'];
  /** Accepted granularity — see `ui/number-input`. Any number when omitted. */
  step?: NumberInputProps['step'];
};

/**
 * A `ui/number-input` bound to a numeric setting: values within the declared
 * bounds persist immediately; invalid text keeps the last valid value and
 * marks the input until corrected (the validation itself lives in
 * `NumberInput`).
 *
 * @param props - {@link SettingNumberInputProps}.
 * @returns The rendered input.
 * @example
 * ```tsx
 * <SettingNumberInput setting="shortJumpSpan" min={1} step={1} />
 * ```
 */
export const SettingNumberInput: FC<SettingNumberInputProps> = ({
  setting,
  min,
  max,
  step,
}) => {
  const [value, setValue] = useSetting(setting);

  return (
    <NumberInput
      size="sm"
      className="w-16"
      value={value}
      onChange={setValue}
      min={min}
      max={max}
      step={step}
    />
  );
};
