import type { FC } from 'react';

import { IconBase, type IconProps } from './icon-base';

/**
 * Search/filter (cue text search).
 *
 * @param props - Standard icon props ({@link IconProps}): `size` (px,
 *   default 18), `className`, and an accessible `title`.
 * @returns The rendered SVG icon.
 */
export const SearchIcon: FC<IconProps> = (props) => {
  return (
    <IconBase {...props}>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M20 20l-4.3-4.3" />
    </IconBase>
  );
};
