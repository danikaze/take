import type { FC } from 'react';

import { IconBase, type IconProps } from './icon-base';

/**
 * A `debug` log entry — detail for diagnosing (the Logs screen's entries and
 * level filter): a bug.
 *
 * @param props - Standard icon props ({@link IconProps}): `size` (px,
 *   default 18), `className`, and an accessible `title`.
 * @returns The rendered SVG icon.
 */
export const LogDebugIcon: FC<IconProps> = (props) => {
  return (
    <IconBase {...props}>
      <rect x="8.25" y="8.25" width="7.5" height="12" rx="3.75" />
      <path d="M9.75 8.25a2.25 2.25 0 0 1 4.5 0" />
      <path d="M12 12v8.25" />
      <path d="M8.25 13.5H4.5M15.75 13.5h3.75M8.25 17.25l-3 1.5M15.75 17.25l3 1.5M8.75 10.5l-3-2.25M15.25 10.5l3-2.25M10.5 6.25 9 4.5M13.5 6.25 15 4.5" />
    </IconBase>
  );
};
