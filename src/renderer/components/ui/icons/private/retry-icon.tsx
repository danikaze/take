import type { FC } from 'react';

import { IconBase, type IconProps } from './icon-base';

/**
 * Retry a failed job.
 *
 * @param props - Standard icon props ({@link IconProps}): `size` (px,
 *   default 18), `className`, and an accessible `title`.
 * @returns The rendered SVG icon.
 */
export const RetryIcon: FC<IconProps> = (props) => {
  return (
    <IconBase {...props}>
      <path d="M20 12a8 8 0 1 1-2.3-5.6" />
      <path d="M20 3.5V8h-4.5" />
    </IconBase>
  );
};
