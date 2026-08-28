import type { FC } from 'react';

import { IconBase, type IconProps } from './icon-base';

/**
 * Add something (add stream, new item).
 *
 * @param props - Standard icon props ({@link IconProps}): `size` (px,
 *   default 18), `className`, and an accessible `title`.
 * @returns The rendered SVG icon.
 */
export const AddIcon: FC<IconProps> = (props) => {
  return (
    <IconBase {...props}>
      <path d="M12 5v14M5 12h14" />
    </IconBase>
  );
};
