import type { FC } from 'react';

import { IconBase, type IconProps } from './icon-base';

/** A centered minus for decrement controls. */
export const MinusIcon: FC<IconProps> = (props) => (
  <IconBase {...props}>
    <path d="M5 12h14" />
  </IconBase>
);
