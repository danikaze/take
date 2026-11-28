import { useCallback, useEffect, useRef } from 'react';
import type { FC, PropsWithChildren } from 'react';
import { useDrag, useDrop } from 'react-dnd';
import { getEmptyImage } from 'react-dnd-html5-backend';

import { StreamListItem } from '@renderer/components/shared/stream-list-item';
import type { StreamListItemProps } from '@renderer/components/shared/stream-list-item';

type StreamDrag = {
  index: number;
};

type SortableStreamRowProps = StreamListItemProps & {
  position: number;
  onDragEnd: () => void;
  onReorder: (from: number, to: number) => void;
  previous?: number;
  next?: number;
};

const STREAM_ROW = 'take-stream-row';

export const SortableStreamRow: FC<SortableStreamRowProps> = ({
  position,
  onDragEnd,
  onReorder,
  previous,
  next,
  ...props
}) => {
  const { stream } = props;
  const label = `${stream.type} stream ${stream.index}`;
  const [{ isDragging }, drag, preview] = useDrag<
    StreamDrag,
    void,
    { isDragging: boolean }
  >({
    type: STREAM_ROW,
    item: { index: stream.index },
    end: onDragEnd,
    collect: (monitor) => ({ isDragging: monitor.isDragging() }),
  });
  const connectGrip = useCallback(
    (node: HTMLButtonElement | null) => {
      drag(node);
    },
    [drag]
  );

  useEffect(() => {
    preview(getEmptyImage());
  }, [preview]);

  return (
    <div
      style={{ order: position }}
      className={
        isDragging
          ? 'relative outline-2 -outline-offset-2 outline-accent'
          : undefined
      }
    >
      <StreamListItem
        {...props}
        reordering={isDragging}
        reorderGrip={
          <button
            ref={connectGrip}
            type="button"
            aria-label={`Reorder ${label}`}
            title={`Reorder ${label} (Up or Down)`}
            className="flex size-6 cursor-grab items-center justify-center rounded hover:bg-black/10 focus-visible:outline-2 focus-visible:outline-accent active:cursor-grabbing"
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => {
              const target =
                event.key === 'ArrowUp'
                  ? previous
                  : event.key === 'ArrowDown'
                    ? next
                    : undefined;
              if (target === undefined) return;
              event.preventDefault();
              event.stopPropagation();
              onReorder(stream.index, target);
            }}
          >
            <span aria-hidden="true" className="grid grid-cols-2 gap-0.5">
              {Array.from({ length: 6 }, (_, dot) => (
                <span key={dot} className="size-0.5 rounded-full bg-current" />
              ))}
            </span>
          </button>
        }
      />
    </div>
  );
};

type StreamDropListProps = PropsWithChildren<{
  onDragToSlot: (from: number, slot: number, commit: boolean) => void;
}>;

/** Resolves both preview and drop against the pointer's vertical slot. */
export const StreamDropList: FC<StreamDropListProps> = ({
  children,
  onDragToSlot,
}) => {
  const list = useRef<HTMLDivElement>(null);
  const [, drop] = useDrop<StreamDrag, void>({
    accept: STREAM_ROW,
    hover: (item, monitor) => {
      const y = monitor.getClientOffset()?.y;
      if (y !== undefined) onDragToSlot(item.index, slotAt(y), false);
    },
    drop: (item, monitor) => {
      const y = monitor.getClientOffset()?.y;
      if (y !== undefined) onDragToSlot(item.index, slotAt(y), true);
    },
  });

  function slotAt(y: number): number {
    if (!list.current) return -1;
    // Each child retains its DOM position during a drag and moves via CSS order.
    const rows = Array.from(list.current.children);
    const hovered = rows.find((row) => {
      const { top, bottom } = row.getBoundingClientRect();
      return y >= top && y < bottom;
    });
    return hovered instanceof HTMLElement ? Number(hovered.style.order) : -1;
  }

  const connectList = useCallback(
    (node: HTMLDivElement | null) => {
      list.current = node;
      drop(node);
    },
    [drop]
  );
  return (
    <div ref={connectList} className="flex flex-col">
      {children}
    </div>
  );
};
