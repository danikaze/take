import type { FC } from 'react';

import { IconBase, type IconProps } from './icon-base';

/** Evenly spaced cues between two fixed anchors. */
export const DistributeCuesIcon: FC<IconProps> = (props) => (
  <IconBase {...props}>
    <path d="M3 4v16M21 4v16M9 7v10M15 7v10" />
  </IconBase>
);
