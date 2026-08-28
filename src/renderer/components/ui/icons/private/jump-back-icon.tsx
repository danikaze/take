import type { FC } from 'react';

import { IconBase, type IconProps } from './icon-base';

/**
 * Jump N seconds back.
 *
 * @param props - Standard icon props ({@link IconProps}): `size` (px,
 *   default 18), `className`, and an accessible `title`.
 * @returns The rendered SVG icon.
 */
export const JumpBackIcon: FC<IconProps> = (props) => {
  return (
    <IconBase {...props}>
      <path d="M11.5 6 5.5 12l6 6M18.5 6l-6 6 6 6" />
    </IconBase>
  );
};
