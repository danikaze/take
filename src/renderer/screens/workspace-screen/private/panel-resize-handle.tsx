import { clsx } from 'clsx';
import { useRef } from 'react';
import type { FC, PointerEvent } from 'react';

type PanelResizeHandleProps = {
  axis: 'columns' | 'rows';
  label: string;
  boundary: number;
  minimums: readonly number[];
  onResize: (sizes: number[], commit: boolean) => void;
};

/** Resizes the grid tracks on either side of a Workspace panel gap. */
export const PanelResizeHandle: FC<PanelResizeHandleProps> = ({
  axis,
  label,
  boundary,
  minimums,
  onResize,
}) => {
  const drag = useRef<{
    pointerId: number;
    origin: number;
    sizes: number[];
    latest?: number[];
  }>(null);
  const columns = axis === 'columns';

  const readSizes = (handle: HTMLElement): number[] => {
    const grid = handle.parentElement!.parentElement!;
    const style = getComputedStyle(grid);
    const tracks = columns ? style.gridTemplateColumns : style.gridTemplateRows;
    return tracks.split(' ').map((track) => parseFloat(track));
  };

  const resize = (sizes: number[], delta: number): number[] => {
    const before = boundary - 1;
    // Each handle is rendered between two explicit tracks with known minima.
    const beforeSize = sizes[before]!;
    const afterSize = sizes[boundary]!;
    const change = Math.min(
      afterSize - minimums[boundary]!,
      Math.max(minimums[before]! - beforeSize, delta)
    );
    const next = [...sizes];
    next[before] = beforeSize + change;
    next[boundary] = afterSize - change;
    return next;
  };

  const position = (event: PointerEvent): number =>
    columns ? event.clientX : event.clientY;

  return (
    <div
      role="separator"
      aria-label={label}
      aria-orientation={columns ? 'vertical' : 'horizontal'}
      tabIndex={0}
      className={clsx(
        'absolute z-10 touch-none rounded-sm hover:bg-accent/40 active:bg-accent/60 focus-visible:bg-accent/60',
        columns
          ? 'inset-y-0 right-full w-2 cursor-col-resize'
          : 'inset-x-0 bottom-full h-2 cursor-row-resize'
      )}
      onPointerDown={(event) => {
        if (!event.isPrimary || event.button !== 0) return;

        event.currentTarget.focus({ preventScroll: true });
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = {
          pointerId: event.pointerId,
          origin: position(event),
          sizes: readSizes(event.currentTarget),
        };
      }}
      onPointerMove={(event) => {
        const current = drag.current;
        if (current?.pointerId === event.pointerId) {
          current.latest = resize(
            current.sizes,
            position(event) - current.origin
          );
          onResize(current.latest, false);
        }
      }}
      onLostPointerCapture={() => {
        const latest = drag.current?.latest;
        drag.current = null;
        if (latest) onResize(latest, true);
      }}
      onKeyDown={(event) => {
        const decrease = columns ? 'ArrowLeft' : 'ArrowUp';
        const increase = columns ? 'ArrowRight' : 'ArrowDown';
        if (event.key !== decrease && event.key !== increase) return;

        event.preventDefault();
        onResize(
          resize(
            readSizes(event.currentTarget),
            event.key === increase ? 16 : -16
          ),
          true
        );
      }}
    />
  );
};
