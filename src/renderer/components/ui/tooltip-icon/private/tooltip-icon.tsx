import { clsx } from 'clsx';
import type { FC, ReactNode } from 'react';

import { HearingImpairedIcon, InfoIcon } from '@renderer/components/ui/icons';
import { Tooltip } from '@renderer/components/ui/tooltip';
import type { TooltipProps } from '@renderer/components/ui/tooltip';

/**
 * The glyphs a {@link TooltipIcon} can show, named by role. Extend the map as
 * new note kinds appear (warning, help, …).
 */
const TOOLTIP_ICONS = {
  info: InfoIcon,
  hearingImpaired: HearingImpairedIcon,
};

/** Kind of glyph a {@link TooltipIcon} shows. */
export type TooltipIconKind = keyof typeof TOOLTIP_ICONS;

/** Props for {@link TooltipIcon}. */
export type TooltipIconProps = {
  /** Which glyph to show. Defaults to `info`. */
  icon?: TooltipIconKind;
  /** Which side of the icon the bubble appears on. Defaults to `top`. */
  side?: TooltipProps['side'];
  /** Bubble alignment relative to the icon. Defaults to `center`. */
  align?: TooltipProps['align'];
  /** Extra classes for the trigger. */
  className?: string;
  /** Accessible label for the icon trigger. */
  label?: string;
  /** Use the danger color for a warning or error. */
  tone?: 'danger';
  /** The bubble content (short — the bubble stays on one line). */
  children: ReactNode;
};

/**
 * THE standard way to attach a note to a label or heading: a small muted
 * glyph whose tooltip holds the note. Composes `ui/tooltip` + `ui/icons` so
 * call sites neither wrap a trigger element nor pick a glyph component.
 *
 * @param props - {@link TooltipIconProps}.
 * @returns The rendered icon with its tooltip.
 * @example
 * ```tsx
 * <span>
 *   Short jump <TooltipIcon>Transport buttons, or ←/→</TooltipIcon>
 * </span>
 * ```
 */
export const TooltipIcon: FC<TooltipIconProps> = ({
  icon = 'info',
  side,
  align,
  className,
  label,
  tone,
  children,
}) => {
  const Icon = TOOLTIP_ICONS[icon];

  return (
    <Tooltip
      content={children}
      side={side}
      align={align}
      className={clsx('align-middle', className)}
    >
      <span
        tabIndex={0}
        aria-label={label}
        className={clsx(
          'inline-flex cursor-help items-center rounded focus-visible:ring-2 focus-visible:ring-accent/50 focus-visible:outline-none',
          tone === 'danger' ? 'text-danger' : 'text-ink-soft hover:text-ink'
        )}
      >
        <Icon size={14} />
      </span>
    </Tooltip>
  );
};
