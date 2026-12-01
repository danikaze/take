import type { FC } from 'react';

import { IconBase, type IconProps } from './icon-base';

/** Three cue bars with the affected positions filled. */
export const CueMoveIcon: FC<IconProps & { filled: readonly number[] }> = ({
  filled,
  ...props
}) => (
  <IconBase {...props}>
    {[0, 1, 2].map((index) => (
      <rect
        key={index}
        x={2 + index * 7}
        y={6}
        width={6}
        height={12}
        rx={1}
        fill={filled.includes(index) ? 'currentColor' : 'none'}
      />
    ))}
  </IconBase>
);
