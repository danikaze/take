import type { FC } from 'react';

import { IconBase, type IconProps } from './icon-base';

export const SubtitleSearchIcon: FC<IconProps> = (props) => (
  <IconBase {...props}>
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M11 17H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5M8.5 8.5a2.5 2.5 0 1 0 0 4m6.5-4a2.5 2.5 0 1 0-2.5 4.2M20 19l2.5 2.5"
    />
    <circle cx="17.5" cy="16.5" r="3.5" />
  </IconBase>
);
