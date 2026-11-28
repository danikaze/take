import type { FC } from 'react';

import { IconBase, type IconProps } from './icon-base';

/**
 * Step one frame back.
 *
 * @param props - Standard icon props ({@link IconProps}): `size` (px,
 *   default 18), `className`, and an accessible `title`.
 * @returns The rendered SVG icon.
 */
export const PreviousFrameIcon: FC<IconProps> = (props) => {
  return (
    <IconBase {...props}>
      <path d="M19 5.5v13" />
      <path d="M4 12 14.5 5.5v13z" fill="currentColor" stroke="none" />
    </IconBase>
  );
};
