import { describe, expect, it } from 'vitest';

import {
  filterLogEntries,
  formatLogMessage,
  isLevelEnabled,
  isLogLevel,
  isLogThreshold,
  logEntryMatchesText,
  mergeLogEntries,
} from '@shared/logs';
import type { LogEntry, LogLevel } from '@shared/logs';

/** An entry with `index`, the rest defaulted. */
function entry(
  index: number,
  level: LogLevel = 'info',
  message = `entry ${index}`
): LogEntry {
  return { index, time: 1_000 + index, level, source: 'main', message };
}

describe('isLevelEnabled', () => {
  it('lets a level and every more severe one through', () => {
    expect(isLevelEnabled('error', 'warn')).toBe(true);
    expect(isLevelEnabled('warn', 'warn')).toBe(true);
    expect(isLevelEnabled('info', 'warn')).toBe(false);
    expect(isLevelEnabled('debug', 'info')).toBe(false);
    expect(isLevelEnabled('debug', 'debug')).toBe(true);
  });

  it('lets nothing through when off', () => {
    expect(isLevelEnabled('error', 'off')).toBe(false);
  });
});

describe('isLogLevel / isLogThreshold', () => {
  it('tell the levels from the thresholds, which add off', () => {
    expect(isLogLevel('warn')).toBe(true);
    expect(isLogLevel('off')).toBe(false);
    expect(isLogThreshold('off')).toBe(true);
    expect(isLogThreshold('debug')).toBe(true);
    expect(isLogThreshold('verbose')).toBe(false);
    expect(isLogLevel(undefined)).toBe(false);
  });
});

describe('formatLogMessage', () => {
  it('joins strings and primitives like console does', () => {
    expect(formatLogMessage(['Run', 3, 'took', true, null, undefined])).toBe(
      'Run 3 took true null undefined'
    );
  });

  it('prints an error with its stack, and its cause', () => {
    const cause = new Error('disk full');
    const error = new Error('write failed', { cause });
    const message = formatLogMessage(['Saving:', error]);
    expect(message.startsWith('Saving: Error: write failed\n')).toBe(true);
    expect(message).toContain('Caused by: Error: disk full');
  });

  it('falls back to name and message for an error without a stack', () => {
    const error = new RangeError('too far');
    error.stack = undefined;
    expect(formatLogMessage([error])).toBe('RangeError: too far');
  });

  it('prints objects as JSON, keeping nested errors, bigints and cycles readable', () => {
    const cyclic: Record<string, unknown> = { name: 'loop' };
    cyclic['self'] = cyclic;
    expect(formatLogMessage([{ kind: 'missing', size: 10n }])).toBe(
      '{"kind":"missing","size":"10n"}'
    );
    expect(formatLogMessage([{ error: new TypeError('bad') }])).toBe(
      '{"error":"TypeError: bad"}'
    );
    expect(formatLogMessage([cyclic])).toBe(
      '{"name":"loop","self":"[Circular]"}'
    );
    expect(formatLogMessage([['a', 1]])).toBe('["a",1]');
  });

  it('names functions and prints bigints and symbols', () => {
    expect(formatLogMessage([function probe() {}, 7n, Symbol('id')])).toBe(
      '[function probe] 7n Symbol(id)'
    );
  });
});

describe('mergeLogEntries', () => {
  it('appends entries that come next, in order', () => {
    const merged = mergeLogEntries([entry(0), entry(1)], [entry(2)], 10);
    expect(merged.map(({ index }) => index)).toEqual([0, 1, 2]);
  });

  it('merges a hydration arriving after newer events, without duplicates', () => {
    // Subscribed first: entries 5 and 6 arrived as events; then the list
    // answers with 3..5.
    const merged = mergeLogEntries(
      [entry(5), entry(6)],
      [entry(3), entry(4), entry(5)],
      10
    );
    expect(merged.map(({ index }) => index)).toEqual([3, 4, 5, 6]);
  });

  it('keeps only the most recent entries beyond the limit', () => {
    const merged = mergeLogEntries(
      [entry(0), entry(1), entry(2)],
      [entry(3), entry(4)],
      3
    );
    expect(merged.map(({ index }) => index)).toEqual([2, 3, 4]);
  });

  it('returns an equal list for nothing new', () => {
    const current = [entry(0)];
    expect(mergeLogEntries(current, [], 10)).toEqual(current);
  });
});

describe('logEntryMatchesText / filterLogEntries', () => {
  const entries = [
    entry(0, 'error', 'Run 0b1c failed (exit)'),
    entry(1, 'info', 'Opened /media/Sample.mkv'),
    entry(2, 'debug', 'Run 0b1c starting: ffmpeg -n -i …'),
  ];
  const allLevels = { error: true, warn: true, info: true, debug: true };

  it('matches the text case-insensitively, a blank text matching everything', () => {
    const opened = entry(1, 'info', 'Opened /media/Sample.mkv');
    expect(logEntryMatchesText(opened, 'sample')).toBe(true);
    expect(logEntryMatchesText(opened, '  ')).toBe(true);
    expect(logEntryMatchesText(opened, 'ffmpeg')).toBe(false);
  });

  it('keeps the entries of a shown level whose message contains the text', () => {
    expect(
      filterLogEntries(entries, { text: '0B1C', levels: allLevels }).map(
        ({ index }) => index
      )
    ).toEqual([0, 2]);
    expect(
      filterLogEntries(entries, {
        text: '0b1c',
        levels: { ...allLevels, debug: false },
      }).map(({ index }) => index)
    ).toEqual([0]);
    expect(
      filterLogEntries(entries, { text: '', levels: allLevels })
    ).toHaveLength(3);
  });
});
