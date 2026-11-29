import type { FC, Ref } from 'react';

type ReorderGripProps = {
  label: string;
  gripRef: Ref<HTMLButtonElement>;
  onMove: (direction: -1 | 1) => void;
};

/** Drag handle with arrow-key reordering while focused. */
export const ReorderGrip: FC<ReorderGripProps> = ({
  label,
  gripRef,
  onMove,
}) => (
  <button
    ref={gripRef}
    type="button"
    aria-label={`Reorder ${label}`}
    title={`Reorder ${label} (Up or Down)`}
    className="flex size-6 cursor-grab items-center justify-center rounded hover:bg-black/10 focus-visible:outline-2 focus-visible:outline-accent active:cursor-grabbing"
    onClick={(event) => event.stopPropagation()}
    onKeyDown={(event) => {
      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
      const direction = event.key === 'ArrowUp' ? -1 : 1;
      event.preventDefault();
      event.stopPropagation();
      onMove(direction);
    }}
  >
    <span aria-hidden="true" className="grid grid-cols-2 gap-0.5">
      {Array.from({ length: 6 }, (_, dot) => (
        <span key={dot} className="size-0.5 rounded-full bg-current" />
      ))}
    </span>
  </button>
);
