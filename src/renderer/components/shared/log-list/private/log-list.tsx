import { clsx } from 'clsx';
import { memo, useLayoutEffect, useRef } from 'react';
import type { FC, ReactNode } from 'react';

import { LogLevelIcon } from '@renderer/components/shared/log-level-icon';
import { Card } from '@renderer/components/ui/card';
import type { LogEntry, LogLevel } from '@shared/logs';
import type { Pixels } from '@shared/types';
import { formatLogTime } from '@shared/utils/format';

/**
 * How close to the bottom still counts as "at the bottom": the list keeps
 * following new entries while scrolled within this distance of the end.
 */
const FOLLOW_DISTANCE: Pixels = 16;

/** Each level's row tint — the severe ones stand out while scrolling. */
const ROW_TINTS: Record<LogLevel, string | undefined> = {
  error: 'bg-danger-soft/60',
  warn: 'bg-warn-soft/60',
  info: undefined,
  debug: undefined,
};

/** Props for {@link LogRow}. */
type LogRowProps = {
  /** The entry to render. */
  entry: LogEntry;
};

/**
 * One entry: its clock time, level icon, source and message (a multi-line
 * message — a stack trace — keeps its line breaks).
 *
 * @param props - {@link LogRowProps}.
 * @returns The rendered row.
 */
const LogRowView: FC<LogRowProps> = ({ entry }) => {
  return (
    <li
      className={clsx(
        'flex items-start gap-2 border-b border-line-soft px-2 py-1 last:border-b-0 select-text',
        ROW_TINTS[entry.level]
      )}
    >
      <time
        dateTime={new Date(entry.time).toISOString()}
        className="shrink-0 text-ink-soft tabular-nums"
      >
        {formatLogTime(entry.time)}
      </time>
      <LogLevelIcon level={entry.level} size={13} title={entry.level} />
      <span className="w-13 shrink-0 text-ink-soft">{entry.source}</span>
      <span className="min-w-0 grow wrap-break-words whitespace-pre-wrap text-ink">
        {entry.message}
      </span>
    </li>
  );
};

/**
 * {@link LogRowView}, memoized: entries are immutable, so a new entry
 * renders only its own row, not the thousands already listed.
 */
const LogRow = memo(LogRowView);

/** Props for {@link LogList}. */
export type LogListProps = {
  /** The entries to show, oldest first. */
  entries: readonly LogEntry[];
  /** Shown INSTEAD of the list while `entries` is empty (an empty state). */
  empty?: ReactNode;
  /** Extra classes for the outer card (give it a height, e.g. `grow`). */
  className?: string;
};

/**
 * The application log as a scrolling list, oldest entry at the top — one
 * row per entry (time, level, source, message), errors and warnings
 * tinted. Like a terminal, it FOLLOWS new entries while scrolled to the
 * bottom, and stays put once the user scrolls up to read.
 *
 * @param props - {@link LogListProps}.
 * @returns The rendered list, or `empty` when there are no entries.
 */
export const LogList: FC<LogListProps> = ({ entries, empty, className }) => {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const followingRef = useRef(true);

  // New entries (or a filter change): back to the bottom when following.
  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller || !followingRef.current) return;
    scroller.scrollTop = scroller.scrollHeight;
  }, [entries]);

  /** Tracks whether the user is reading the end (follow) or scrolled up (stay). */
  const updateFollowing = (): void => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    followingRef.current =
      scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight <=
      FOLLOW_DISTANCE;
  };

  if (entries.length === 0) {
    return <>{empty}</>;
  }

  return (
    <Card flush className={className}>
      <div
        ref={scrollerRef}
        onScroll={updateFollowing}
        className="min-h-0 flex-1 overflow-auto [scrollbar-color:var(--color-ink-soft)_var(--color-panel)]"
      >
        <ol
          aria-label="Log entries"
          className="font-mono text-[11px] leading-4"
        >
          {entries.map((entry) => (
            <LogRow key={entry.index} entry={entry} />
          ))}
        </ol>
      </div>
    </Card>
  );
};
