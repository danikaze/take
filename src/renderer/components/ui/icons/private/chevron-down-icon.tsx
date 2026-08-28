import type { FC } from 'react';

import { IconBase, type IconProps } from './icon-base';

/**
 * Expand/collapse indicator (selects, dropdowns).
 *
 * @param props - Standard icon props ({@link IconProps}): `size` (px,
 *   default 18), `className`, and an accessible `title`.
 * @returns The rendered SVG icon.
 */
export const ChevronDownIcon: FC<IconProps> = (props) => {
  return (
    <IconBase {...props}>
      <path d="M6 9.5l6 6 6-6" />
    </IconBase>
  );
};
