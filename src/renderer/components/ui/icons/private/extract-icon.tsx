import type { FC } from 'react';

import { IconBase, type IconProps } from './icon-base';

/**
 * Extract a stream to its own file.
 *
 * @param props - Standard icon props ({@link IconProps}): `size` (px,
 *   default 18), `className`, and an accessible `title`.
 * @returns The rendered SVG icon.
 */
export const ExtractIcon: FC<IconProps> = (props) => {
  return (
    <IconBase {...props}>
      <path d="M12 3.5V14M8 10.5l4 4 4-4" />
      <path d="M4 16.5V19a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2.5" />
    </IconBase>
  );
};
