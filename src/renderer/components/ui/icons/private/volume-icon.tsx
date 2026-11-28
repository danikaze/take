import type { FC } from 'react';

import { IconBase, type IconProps } from './icon-base';

/**
 * Volume control.
 *
 * @param props - Standard icon props ({@link IconProps}): `size` (px,
 *   default 18), `className`, and an accessible `title`.
 * @returns The rendered SVG icon.
 */
export const VolumeIcon: FC<IconProps & { muted?: boolean }> = ({
  muted,
  ...props
}) => {
  return (
    <IconBase {...props}>
      <path d="M11 5 6.5 9H3.5v6h3L11 19V5z" />
      {muted ? (
        <path className="text-danger" d="m15 9.5 5 5m0-5-5 5" />
      ) : (
        <>
          <path d="M14 9a4.2 4.2 0 0 1 0 6" />
          <path d="M17 6a8.5 8.5 0 0 1 0 12" />
        </>
      )}
    </IconBase>
  );
};
