import type { FC } from 'react';

import { IconBase, type IconProps } from './icon-base';

/**
 * The Jobs screen (nav rail).
 *
 * @param props - Standard icon props ({@link IconProps}): `size` (px,
 *   default 18), `className`, and an accessible `title`.
 * @returns The rendered SVG icon.
 */
export const JobsIcon: FC<IconProps> = (props) => {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </IconBase>
  );
};
