import type { FC } from 'react';

import { IconBase, type IconProps } from './icon-base';

export const MagnetIcon: FC<IconProps> = (props) => (
  <IconBase {...props}>
    <g transform="rotate(-135 12 12)">
      <path d="M4 16v-4a8 8 0 0 1 16 0v4M9 16v-4a3 3 0 0 1 6 0v4" />
      <path
        d="M3 14h7v4a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1zm11 0h7v4a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1z"
        fill="currentColor"
        stroke="none"
      />
    </g>
  </IconBase>
);
