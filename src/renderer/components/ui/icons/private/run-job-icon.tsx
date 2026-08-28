import type { FC } from 'react';

import { IconBase, type IconProps } from './icon-base';

/**
 * Run a pending job.
 *
 * @param props - Standard icon props ({@link IconProps}): `size` (px,
 *   default 18), `className`, and an accessible `title`.
 * @returns The rendered SVG icon.
 */
export const RunJobIcon: FC<IconProps> = (props) => {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M10 8.8v6.4l5.5-3.2L10 8.8z" fill="currentColor" stroke="none" />
    </IconBase>
  );
};
