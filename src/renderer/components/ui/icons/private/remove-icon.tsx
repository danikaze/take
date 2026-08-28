import type { FC } from 'react';

import { IconBase, type IconProps } from './icon-base';

/**
 * Remove/delete something (stage stream removal).
 *
 * @param props - Standard icon props ({@link IconProps}): `size` (px,
 *   default 18), `className`, and an accessible `title`.
 * @returns The rendered SVG icon.
 */
export const RemoveIcon: FC<IconProps> = (props) => {
  return (
    <IconBase {...props}>
      <path d="M4.5 7h15M9.5 7V5.5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1V7" />
      <path d="M6.5 7l1 12a2 2 0 0 0 2 2h5a2 2 0 0 0 2-2l1-12" />
      <path d="M10 11v6M14 11v6" />
    </IconBase>
  );
};
