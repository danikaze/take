import type { FC } from 'react';

import { IconBase, type IconProps } from './icon-base';

/**
 * Start playback.
 *
 * @param props - Standard icon props ({@link IconProps}): `size` (px,
 *   default 18), `className`, and an accessible `title`.
 * @returns The rendered SVG icon.
 */
export const PlayIcon: FC<IconProps> = (props) => {
  return (
    <IconBase {...props}>
      <path d="M8 5.5v13l10.5-6.5L8 5.5z" fill="currentColor" stroke="none" />
    </IconBase>
  );
};
