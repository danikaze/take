import type { FC } from 'react';

import { IconBase, type IconProps } from './icon-base';

/** A waveform scaled to its upper and lower display bounds. */
export const NormalizeWaveformIcon: FC<IconProps> = (props) => (
  <IconBase {...props}>
    <path d="M4 3h16M4 21h16M3 12h4l3-6 4 12 3-6h4" />
  </IconBase>
);
