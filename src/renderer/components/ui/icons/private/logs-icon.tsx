import type { FC } from 'react';

import { IconBase, type IconProps } from './icon-base';

/**
 * The Logs screen (the nav rail's bottom info slot): a page of text lines.
 *
 * @param props - Standard icon props ({@link IconProps}): `size` (px,
 *   default 18), `className`, and an accessible `title`.
 * @returns The rendered SVG icon.
 */
export const LogsIcon: FC<IconProps> = (props) => {
  return (
    <IconBase {...props}>
      <path d="M14.25 3H6.75A1.5 1.5 0 0 0 5.25 4.5v15A1.5 1.5 0 0 0 6.75 21h10.5a1.5 1.5 0 0 0 1.5-1.5V7.5L14.25 3Z" />
      <path d="M14.25 3v4.5h4.5" />
      <path d="M8.25 11.25h7.5M8.25 14.25h7.5M8.25 17.25h4.5" />
    </IconBase>
  );
};
