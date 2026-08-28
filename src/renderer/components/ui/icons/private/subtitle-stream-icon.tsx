import type { FC } from 'react';

import { IconBase, type IconProps } from './icon-base';

/**
 * A subtitle stream (streams panel, filters).
 *
 * @param props - Standard icon props ({@link IconProps}): `size` (px,
 *   default 18), `className`, and an accessible `title`.
 * @returns The rendered SVG icon.
 */
export const SubtitleStreamIcon: FC<IconProps> = (props) => {
  return (
    <IconBase {...props}>
      <path d="M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-6.5L8 21v-4H5a2 2 0 0 1-2-2V6z" />
      <path d="M7 8.8h10M7 12h6" />
    </IconBase>
  );
};
