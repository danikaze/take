import type { FC } from 'react';

import { IconBase, type IconProps } from './icon-base';

/** Merge separate tracks into one. */
export const MergeIcon: FC<IconProps> = (props) => (
  <IconBase {...props}>
    <path d="M4 5h3c4 0 4 7 8 7h5M4 19h3c4 0 4-7 8-7m1-4 4 4-4 4" />
  </IconBase>
);
