import type { FC } from 'react';

import { IconBase, type IconProps } from './icon-base';

/**
 * A video stream (streams panel, filters).
 *
 * @param props - Standard icon props ({@link IconProps}): `size` (px,
 *   default 18), `className`, and an accessible `title`.
 * @returns The rendered SVG icon.
 */
export const VideoStreamIcon: FC<IconProps> = (props) => {
  return (
    <IconBase {...props}>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M7.5 5v14M16.5 5v14M3 9.5h4.5M3 14.5h4.5M16.5 9.5H21M16.5 14.5H21" />
    </IconBase>
  );
};
