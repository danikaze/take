import type { FC } from 'react';

import { IconBase, type IconProps } from './icon-base';

/**
 * Cancel a running job.
 *
 * @param props - Standard icon props ({@link IconProps}): `size` (px,
 *   default 18), `className`, and an accessible `title`.
 * @returns The rendered SVG icon.
 */
export const CancelJobIcon: FC<IconProps> = (props) => {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <rect
        x="8.75"
        y="8.75"
        width="6.5"
        height="6.5"
        rx="1"
        fill="currentColor"
        stroke="none"
      />
    </IconBase>
  );
};
