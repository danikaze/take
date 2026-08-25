import type { FC, ReactNode } from 'react';

/** Props accepted by every icon component. */
export type IconProps = {
  /** Rendered width and height, in pixels. Defaults to `18`. */
  size?: number;
  /** Extra classes (e.g. a text color — icons inherit `currentColor`). */
  className?: string;
  /** Accessible label; without it the icon is decorative (aria-hidden). */
  title?: string;
};

/** Props for {@link IconBase}. */
type IconBaseProps = IconProps & {
  /** The SVG shapes (paths, circles, …) drawn inside the 24×24 viewBox. */
  children: ReactNode;
};

/**
 * Shared SVG shell for every icon: 24×24 viewBox, stroke-based drawing in
 * `currentColor` so icons inherit the surrounding text color (and theme).
 *
 * @param props - {@link IconProps} plus the SVG shapes to draw.
 * @returns The rendered SVG element.
 */
export const IconBase: FC<IconBaseProps> = ({
  size = 18,
  className,
  title,
  children,
}) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      role={title ? 'img' : 'presentation'}
      aria-hidden={title ? undefined : true}
    >
      {title ? <title>{title}</title> : null}
      {children}
    </svg>
  );
};
