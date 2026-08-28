import type { FC } from 'react';

import { IconBase, type IconProps } from './icon-base';

/**
 * Edit something (stream metadata, cue text).
 *
 * @param props - Standard icon props ({@link IconProps}): `size` (px,
 *   default 18), `className`, and an accessible `title`.
 * @returns The rendered SVG icon.
 */
export const EditIcon: FC<IconProps> = (props) => {
  return (
    <IconBase {...props}>
      <path d="M4.5 19.5l1-4L16.6 4.4a2.05 2.05 0 0 1 2.9 2.9L8.5 18.5l-4 1z" />
    </IconBase>
  );
};
