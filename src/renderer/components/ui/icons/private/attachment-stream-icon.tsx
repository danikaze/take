import type { FC } from 'react';

import { IconBase, type IconProps } from './icon-base';

/**
 * An attachment stream, e.g. embedded fonts (streams panel).
 *
 * @param props - Standard icon props ({@link IconProps}): `size` (px,
 *   default 18), `className`, and an accessible `title`.
 * @returns The rendered SVG icon.
 */
export const AttachmentStreamIcon: FC<IconProps> = (props) => {
  return (
    <IconBase {...props}>
      <path d="M20.5 12.4 12 20.9a5.3 5.3 0 0 1-7.5-7.5l8.8-8.8a3.5 3.5 0 0 1 5 5l-8.9 8.8a1.75 1.75 0 0 1-2.5-2.5l8.2-8.1" />
    </IconBase>
  );
};
