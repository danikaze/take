import type { FC } from 'react';

import { IconBase, type IconProps } from './icon-base';

/**
 * Open a media file (top bar, empty workspace).
 *
 * @param props - Standard icon props ({@link IconProps}): `size` (px,
 *   default 18), `className`, and an accessible `title`.
 * @returns The rendered SVG icon.
 */
export const OpenMediaIcon: FC<IconProps> = (props) => {
  return (
    <IconBase {...props}>
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" />
      <path d="M12 10.5v5M9.5 13h5" />
    </IconBase>
  );
};
