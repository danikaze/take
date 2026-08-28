import type { FC } from 'react';

import { IconBase, type IconProps } from './icon-base';

/**
 * Pause playback.
 *
 * @param props - Standard icon props ({@link IconProps}): `size` (px,
 *   default 18), `className`, and an accessible `title`.
 * @returns The rendered SVG icon.
 */
export const PauseIcon: FC<IconProps> = (props) => {
  return (
    <IconBase {...props}>
      <path d="M9 5.5v13M15 5.5v13" strokeWidth="2.6" />
    </IconBase>
  );
};
