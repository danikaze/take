import type { FC } from 'react';

import { IconBase, type IconProps } from './icon-base';

/**
 * Discard a pending job or staged change.
 *
 * @param props - Standard icon props ({@link IconProps}): `size` (px,
 *   default 18), `className`, and an accessible `title`.
 * @returns The rendered SVG icon.
 */
export const DiscardIcon: FC<IconProps> = (props) => {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M9 9l6 6M15 9l-6 6" />
    </IconBase>
  );
};
