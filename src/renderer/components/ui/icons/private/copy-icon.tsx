import type { FC } from 'react';

import { IconBase, type IconProps } from './icon-base';

/** Two overlapping sheets representing a copy action. */
export const CopyIcon: FC<IconProps> = (props) => (
  <IconBase {...props}>
    <rect x="8" y="8" width="12" height="12" rx="2" />
    <path d="M16 4H6a2 2 0 0 0-2 2v10" />
  </IconBase>
);
