import { clsx } from 'clsx';
import type { FC, ReactNode } from 'react';

import { InfoIcon } from '@renderer/components/ui/icons';
import { Tooltip } from '@renderer/components/ui/tooltip';
import type { TooltipProps } from '@renderer/components/ui/tooltip';

/**
 * The glyphs a {@link TooltipIcon} can show, named by role. Extend the map as
 * new note kinds appear (warning, help, …).
 */
const TOOLTIP_ICONS = {
  info: InfoIcon,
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
        className={clsx(
          'inline-flex cursor-help items-center rounded text-ink-soft',
          'hover:text-ink focus-visible:ring-2 focus-visible:ring-accent/50 focus-visible:outline-none'
        )}
      >
        <Icon size={14} />
      </span>
    </Tooltip>
  );
};
