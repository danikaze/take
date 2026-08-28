import type { FC } from 'react';

import { IconBase, type IconProps } from './icon-base';

/**
 * An audio stream (streams panel, filters).
 *
 * @param props - Standard icon props ({@link IconProps}): `size` (px,
 *   default 18), `className`, and an accessible `title`.
 * @returns The rendered SVG icon.
 */
export const AudioStreamIcon: FC<IconProps> = (props) => {
  return (
    <IconBase {...props}>
      <path d="M11 5 6.5 9H3.5v6h3L11 19V5z" />
      <path d="M15 9a4.2 4.2 0 0 1 0 6M17.8 6.5a8 8 0 0 1 0 11" />
    </IconBase>
  );
};
