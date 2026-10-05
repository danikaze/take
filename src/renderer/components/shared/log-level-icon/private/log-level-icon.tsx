import { clsx } from 'clsx';
import type { FC } from 'react';

import {
  LogDebugIcon,
  LogErrorIcon,
  LogInfoIcon,
  LogWarningIcon,
} from '@renderer/components/ui/icons';
import type { IconProps } from '@renderer/components/ui/icons';
import type { LogLevel } from '@shared/logs';

/** Each level's glyph. */
const LEVEL_ICONS: Record<LogLevel, FC<IconProps>> = {
  error: LogErrorIcon,
  warn: LogWarningIcon,
  info: LogInfoIcon,
  debug: LogDebugIcon,
};

/** Each level's color (semantic tokens, so both themes follow). */
const LEVEL_COLORS: Record<LogLevel, string> = {
  error: 'text-danger',
  warn: 'text-warn',
  info: 'text-accent',
  debug: 'text-ink-soft',
};

/** Props for {@link LogLevelIcon}. */
export type LogLevelIconProps = {
  /** The level to show. */
  level: LogLevel;
  /** Rendered width and height, in pixels. Defaults to `14`. */
  size?: number;
  /** Accessible label; without it the icon is decorative (its text says the level). */
  title?: string;
  /** Extra classes merged after the built-in ones. */
  className?: string;
};

/**
 * A log level's icon in the level's color — THE way a level is drawn, so
 * the Logs screen's entries and its level filter can't drift apart.
 *
 * @param props - {@link LogLevelIconProps}.
 * @returns The rendered icon.
 */
export const LogLevelIcon: FC<LogLevelIconProps> = ({
  level,
  size = 14,
  title,
  className,
}) => {
  const Icon = LEVEL_ICONS[level];
  return (
    <Icon
      size={size}
      title={title}
      className={clsx('shrink-0', LEVEL_COLORS[level], className)}
    />
  );
};
