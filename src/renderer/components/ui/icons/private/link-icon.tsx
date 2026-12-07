import type { FC } from 'react';

import { IconBase, type IconProps } from './icon-base';

export const LinkIcon: FC<IconProps> = (props) => (
  <IconBase {...props}>
    <path d="M10 8l3.5-3.5a4.25 4.25 0 0 1 6 6L16 14M14 16l-3.5 3.5a4.25 4.25 0 0 1-6-6L8 10m1 5 6-6" />
  </IconBase>
);
