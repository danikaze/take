import type { FC } from 'react';

import { IconBase, type IconProps } from './icon-base';

export const HearingImpairedIcon: FC<IconProps> = (props) => (
  <IconBase {...props}>
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M4 9a7 7 0 1 1 14 0c0 2.7-1.5 3.8-3 5.1-1.2 1-2 1.9-2 3.4a3.5 3.5 0 0 1-7 0M8 9a3 3 0 1 1 6 0c0 1.5-.8 2.1-1.8 3"
    />
    <path strokeLinecap="round" d="m4 22 16-16" />
  </IconBase>
);
