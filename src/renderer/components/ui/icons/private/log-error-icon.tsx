import type { FC } from 'react';

import { IconBase, type IconProps } from './icon-base';

/**
 * An `error` log entry — something failed (the Logs screen's entries and
 * level filter): a crossed circle.
 *
 * @param props - Standard icon props ({@link IconProps}): `size` (px,
 *   default 18), `className`, and an accessible `title`.
 * @returns The rendered SVG icon.
 */
export const LogErrorIcon: FC<IconProps> = (props) => {
  return (
    <IconBase {...props}>
      <path d="m9.75 9.75 4.5 4.5m0-4.5-4.5 4.5M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
    </IconBase>
  );
};
