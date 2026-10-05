import type { FC } from 'react';

import { IconBase, type IconProps } from './icon-base';

/**
 * An `info` log entry — a notable step (the Logs screen's entries and level
 * filter): an "i" in a circle.
 *
 * @param props - Standard icon props ({@link IconProps}): `size` (px,
 *   default 18), `className`, and an accessible `title`.
 * @returns The rendered SVG icon.
 */
export const LogInfoIcon: FC<IconProps> = (props) => {
  return (
    <IconBase {...props}>
      <path d="m11.25 11.25.041-.02a.75.75 0 0 1 1.063.852l-.708 2.836a.75.75 0 0 0 1.063.853l.041-.021M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9-3.75h.008v.008H12V8.25Z" />
    </IconBase>
  );
};
