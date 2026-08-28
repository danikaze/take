import type { FC } from 'react';

import { IconBase, type IconProps } from './icon-base';

/**
 * Reveal a job output in the file manager.
 *
 * @param props - Standard icon props ({@link IconProps}): `size` (px,
 *   default 18), `className`, and an accessible `title`.
 * @returns The rendered SVG icon.
 */
export const ShowInFolderIcon: FC<IconProps> = (props) => {
  return (
    <IconBase {...props}>
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" />
      <path d="M9.5 15.5 15 10M11 10h4v4" />
    </IconBase>
  );
};
