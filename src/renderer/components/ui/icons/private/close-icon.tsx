import type { FC } from 'react';

import { IconBase, type IconProps } from './icon-base';

/**
 * Close/dismiss (file chip, modals).
 *
 * @param props - Standard icon props ({@link IconProps}): `size` (px,
 *   default 18), `className`, and an accessible `title`.
 * @returns The rendered SVG icon.
 */
export const CloseIcon: FC<IconProps> = (props) => {
  return (
    <IconBase {...props}>
      <path d="M6 6l12 12M18 6L6 18" />
    </IconBase>
  );
};
