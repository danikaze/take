import type { FC } from 'react';

import { IconBase, type IconProps } from './icon-base';

/**
 * The app's identity mark — the monochrome cut of the app icon: a
 * clapperboard (a film take) whose clapstick is a bamboo culm (竹, "take").
 * The slate is outlined, the caption lines and the stick are filled, all in
 * `currentColor`, so it sits in running text (the top bar) like any other
 * icon. The full-colour artwork is `assets/app-icon.svg` (About screen, OS
 * icon) — keep the two in step.
 *
 * @param props - Standard icon props ({@link IconProps}): `size` (px,
 *   default 18), `className`, and an accessible `title`.
 * @returns The rendered SVG icon.
 */
export const AppLogoIcon: FC<IconProps> = (props) => {
  return (
    <IconBase {...props}>
      <rect x="3.5" y="11" width="17" height="10" rx="2" />
      <g fill="currentColor" stroke="none">
        <rect x="7" y="14" width="10" height="1.6" rx="0.8" />
        <rect x="7" y="17" width="6.5" height="1.6" rx="0.8" />
        <rect
          x="3.5"
          y="6"
          width="17"
          height="3.5"
          rx="1.5"
          transform="rotate(-14 4 9.5)"
        />
      </g>
    </IconBase>
  );
};
