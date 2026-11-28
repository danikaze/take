import type { FC } from 'react';

import { IconBase, type IconProps } from './icon-base';

/** Transport icon for seeking to the end. */
export const GoToEndIcon: FC<IconProps> = (props) => (
  <IconBase {...props}>
    <path d="M19 5.5v13" />
    <path d="M14.5 12 4 5.5v13z" fill="currentColor" stroke="none" />
  </IconBase>
);
