import type { FC, ReactNode } from 'react';

import { Card } from '@renderer/components/ui/card';

/** Props for {@link SettingsRow}. */
export type SettingsRowProps = {
  /**
   * The setting's name, in the fixed-width label column. A plain string, or
   * text mixed with `ui/kbd` for an inline shortcut (e.g. `Short jump
   * (<Kbd>←</Kbd>/<Kbd>→</Kbd>)`).
   */
  label: ReactNode;
  /** Muted explanation shown after the control (units, scope, caveats). */
  hint?: string;
  /** Align the label with the top of a multi-line control. */
  align?: 'start' | 'center';
  /** The setting's control(s): select, input, checkbox, radio group, …. */
  children: ReactNode;
};

/**
 * One labeled row inside a {@link SettingsGroup}: fixed-width label, the
 * control, and an optional trailing hint.
 *
 * @param props - {@link SettingsRowProps}.
 * @returns The rendered row.
 */
export const SettingsRow: FC<SettingsRowProps> = ({
  label,
  hint,
  align = 'center',
  children,
}) => {
  return (
    <div
      className={`flex min-h-8 gap-2.5 ${align === 'start' ? 'items-start' : 'items-center'}`}
    >
      <span className="w-55 flex-none text-xs text-ink-soft">{label}</span>
      {children}
      {hint && <span className="text-[11px] text-ink-soft">{hint}</span>}
    </div>
  );
};

/** Props for {@link SettingsGroup}. */
export type SettingsGroupProps = {
  /** The section heading (e.g. `Playback`, `Files & output`). */
  title: string;
  /** The section's {@link SettingsRow}s. */
  children: ReactNode;
};

/**
 * One titled section of the Settings screen, stacking {@link SettingsRow}s.
 * Purely presentational — the screen provides the controls and their state.
 *
 * @param props - {@link SettingsGroupProps}.
 * @returns The rendered section.
 * @example
 * ```tsx
 * <SettingsGroup title="Playback">
 *   <SettingsRow
 *     label={<>Short jump (<Kbd>←</Kbd>/<Kbd>→</Kbd>)</>}
 *     hint="seconds"
 *   >
 *     <Input size="sm" className="w-16" value={jump} onChange={setJump} />
 *   </SettingsRow>
 * </SettingsGroup>
 * ```
 */
export const SettingsGroup: FC<SettingsGroupProps> = ({ title, children }) => {
  return (
    <Card>
      <div className="flex flex-col gap-1.5">
        <h3 className="mb-1 text-xs font-semibold tracking-wider text-ink uppercase">
          <span className="inline-block border-b-2 border-transparent group-data-active/settings-section:border-accent">
            {title}
          </span>
        </h3>
        {children}
      </div>
    </Card>
  );
};
