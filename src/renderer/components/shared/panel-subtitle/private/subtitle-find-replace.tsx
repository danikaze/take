import { useState, type FC } from 'react';

import { Button } from '@renderer/components/ui/button';
import { Checkbox } from '@renderer/components/ui/checkbox';
import { Dialog } from '@renderer/components/ui/dialog';
import { Input } from '@renderer/components/ui/input';
import type { SubtitleCue } from '@shared/media';

export type CueTextRange = { index: number; start: number; end: number };

type SearchCursor = CueTextRange & { text: string; replaced?: boolean };

type SubtitleFindReplaceProps = {
  cues: readonly SubtitleCue[];
  order: readonly number[];
  selectedIndex?: number;
  onSelect: (range: CueTextRange) => void;
  onSelectAll?: (indices: readonly number[]) => void;
  onClearHighlight: () => void;
  onReplace: (
    updates: ReadonlyMap<number, string>,
    range?: CueTextRange
  ) => void;
  onClose: () => void;
};

/** Finds literal matches in the active track's editable cue text. */
export const SubtitleFindReplace: FC<SubtitleFindReplaceProps> = ({
  cues,
  order,
  selectedIndex,
  onSelect,
  onSelectAll,
  onClearHighlight,
  onReplace,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [replacement, setReplacement] = useState('');
  const [matchCase, setMatchCase] = useState(false);
  const [cursor, setCursor] = useState<SearchCursor>();
  const [status, setStatus] = useState('');
  const current =
    cursor &&
    cursor.index === selectedIndex &&
    cues[cursor.index]?.text === cursor.text
      ? cursor
      : undefined;

  const pattern = () =>
    new RegExp(
      query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
      matchCase ? 'gu' : 'giu'
    );

  const resetSearch = () => {
    setCursor(undefined);
    setStatus('');
    onClearHighlight();
  };

  const find = (direction: 1 | -1) => {
    const firstPosition = Math.max(0, order.indexOf(selectedIndex ?? -1));
    const expression = pattern();
    for (
      let position = firstPosition;
      position >= 0 && position < order.length;
      position += direction
    ) {
      const index = order[position]!;
      const text = cues[index]!.text;
      const withinCue = current?.index === index ? current : undefined;
      const matches = [...text.matchAll(expression)].filter(
        ({ index: start, 0: value }) =>
          !withinCue ||
          (direction === 1
            ? start >= withinCue.end
            : start + value.length <= withinCue.start)
      );
      const match =
        direction === -1 && (withinCue || position !== firstPosition)
          ? matches.at(-1)
          : matches[0];
      if (!match) continue;
      const range = {
        index,
        start: match.index,
        end: match.index + match[0].length,
      };
      setCursor({ ...range, text });
      setStatus('');
      onSelect(range);
      return;
    }
    setStatus(direction === 1 ? 'No next match.' : 'No previous match.');
  };

  const selectAll = () => {
    const expression = pattern();
    const matches = order.filter(
      (index) => cues[index]!.text.search(expression) !== -1
    );
    if (matches.length === 0) {
      setStatus('No cues matched the given text.');
      return;
    }
    resetSearch();
    onSelectAll?.(matches);
  };

  const replace = () => {
    if (!current || current.replaced) return;
    const { index, start, end } = current;
    const text =
      current.text.slice(0, start) + replacement + current.text.slice(end);
    const range = { index, start, end: start + replacement.length };
    setCursor({ ...range, text, replaced: true });
    setStatus('');
    onReplace(new Map([[index, text]]), range);
  };

  const replaceAll = () => {
    const expression = pattern();
    const updates = new Map<number, string>();
    let count = 0;
    for (const [index, cue] of cues.entries()) {
      const text = cue.text.replace(expression, () => {
        count++;
        return replacement;
      });
      if (text !== cue.text) updates.set(index, text);
    }
    if (updates.size > 0) {
      setCursor(undefined);
      onReplace(updates);
    }
    setStatus(
      count === 0
        ? 'No matches found.'
        : `Replaced ${count} ${count === 1 ? 'match' : 'matches'}.`
    );
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title="Find and replace"
      allowWorkspaceShortcuts
    >
      <div className="grid gap-3">
        <label className="grid gap-1 text-sm">
          Find
          <Input
            autoFocus
            value={query}
            onChange={(text) => {
              setQuery(text);
              resetSearch();
            }}
          />
        </label>
        <label className="grid gap-1 text-sm">
          Replace with
          <Input value={replacement} onChange={setReplacement} />
        </label>
        <Checkbox
          checked={matchCase}
          label="Match case"
          onChange={(checked) => {
            setMatchCase(checked);
            resetSearch();
          }}
        />
      </div>
      <p role="status" className="mt-2 min-h-4 text-xs text-ink-soft">
        {status}
      </p>
      <div className="mt-2 flex flex-wrap justify-end gap-2">
        <Button size="md" disabled={!query} onClick={() => find(-1)}>
          Find previous
        </Button>
        <Button size="md" disabled={!query} onClick={() => find(1)}>
          Find next
        </Button>
        {onSelectAll && (
          <Button size="md" disabled={!query} onClick={selectAll}>
            Select all
          </Button>
        )}
        <Button
          size="md"
          disabled={!current || current.replaced}
          onClick={replace}
        >
          Replace
        </Button>
        <Button
          size="md"
          variant="primary"
          disabled={!query}
          onClick={replaceAll}
        >
          Replace all
        </Button>
      </div>
    </Dialog>
  );
};
