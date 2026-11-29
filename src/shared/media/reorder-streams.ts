import type { StreamDescriptor, StreamStagedState } from './index';

type StreamOrderRow = {
  stream: StreamDescriptor;
  staged?: StreamStagedState;
  reorderBlocked?: boolean;
};

/** Whether a row can move or act as a destination in its type's slots. */
export function canReorderStreamRow(row: StreamOrderRow): boolean {
  return (
    !row.reorderBlocked &&
    row.staged !== 'removed' &&
    !row.stream.readonly &&
    row.stream.type !== 'attachment'
  );
}

/** Reorders the eligible tracks of one type within their original slots. */
export function moveStreamRows<Row extends StreamOrderRow>(
  rows: readonly Row[],
  selected: readonly number[],
  from: number,
  to: number
): readonly Row[] {
  const type = rows.find(({ stream }) => stream.index === from)?.stream.type;
  if (type === undefined || type === 'attachment' || from === to) return rows;

  const peers = rows.filter(
    (row) => canReorderStreamRow(row) && row.stream.type === type
  );
  const source = peers.findIndex(({ stream }) => stream.index === from);
  const target = peers.findIndex(({ stream }) => stream.index === to);
  if (source < 0 || target < 0) return rows;

  const group = selected.includes(from) ? selected : [from];
  if (group.includes(to)) return rows;

  const moved = peers.filter(({ stream }) => group.includes(stream.index));
  const rest = peers.filter(({ stream }) => !group.includes(stream.index));
  const destination = rest.findIndex(({ stream }) => stream.index === to);
  rest.splice(destination + Number(source < target), 0, ...moved);

  const reordered = rest.values();
  return rows.map((row) =>
    peers.includes(row) ? (reordered.next().value ?? row) : row
  );
}
