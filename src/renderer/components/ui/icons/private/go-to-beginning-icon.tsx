import type { FC } from 'react';

import { IconBase, type IconProps } from './icon-base';

/** Transport icon for seeking to the beginning. */
export const GoToBeginningIcon: FC<IconProps> = (props) => (
  <IconBase {...props}>
    <path d="M5 5.5v13" />
    <path d="M9.5 12 20 5.5v13z" fill="currentColor" stroke="none" />
  </IconBase>
);
