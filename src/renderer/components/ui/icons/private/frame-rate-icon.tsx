import type { FC } from 'react';

import { IconBase, type IconProps } from './icon-base';

/** A filmstrip for frame-rate controls. */
export const FrameRateIcon: FC<IconProps> = (props) => (
  <IconBase {...props}>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <path d="M7 4v16m10-16v16M3 9h4m-4 6h4m10-6h4m-4 6h4M7 12h10" />
  </IconBase>
);
