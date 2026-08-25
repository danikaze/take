import { IconBase, type IconProps } from './icon-base';
import type { FC } from 'react';

/**
 * Jump N seconds forward.
 *
 * @param props - Standard icon props ({@link IconProps}): `size` (px,
 *   default 18), `className`, and an accessible `title`.
 * @returns The rendered SVG icon.
 */
export const JumpForwardIcon: FC<IconProps> = (props) => {
  return (
    <IconBase {...props}>
      <path d="M12.5 6l6 6-6 6M5.5 6l6 6-6 6" />
    </IconBase>
  );
};
