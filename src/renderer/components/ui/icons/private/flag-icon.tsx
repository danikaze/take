import type { FC } from 'react';

import { IconBase, type IconProps } from './icon-base';

export const FlagIcon: FC<IconProps> = (props) => (
  <IconBase {...props}>
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M5 21V4m0 1c5-4 9 4 14 0v10c-5 4-9-4-14 0"
    />
  </IconBase>
);
