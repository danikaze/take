import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  createConsoleTransport,
  createIpcTransport,
  createLogger,
  formatConsoleLine,
} from '@main/logs';
import type { LogTransport } from '@main/logs';
import type { LogEntry, LogThreshold } from '@shared/logs';

/** A transport that records what reaches it, at a changeable level. */
function recordingTransport(level: LogThreshold): LogTransport & {
  level: LogThreshold;
  entries: LogEntry[];
} {
  const entries: LogEntry[] = [];
  return {
    level,
    entries,
    write(entry) {
      entries.push(entry);
    },
  };
}

describe('createLogger', () => {
  it('stamps each entry with the next index, the clock and its source', () => {
    let clock = 100;
    const logger = createLogger({ now: () => clock++ });
    const transport = recordingTransport('debug');
    logger.addTransport(transport);

    logger.info('first');
    logger.error('second:', new Error('boom'));
    const recorded = logger.record('warn', 'from the window', 'renderer');

    expect(transport.entries.map(({ index }) => index)).toEqual([0, 1, 2]);
    expect(transport.entries.map(({ time }) => time)).toEqual([100, 101, 102]);
    expect(transport.entries[0]).toMatchObject({
      level: 'info',
      source: 'main',
      message: 'first',
    });
    expect(transport.entries[1]?.message).toMatch(/^second: Error: boom\n/);
    expect(recorded).toEqual(transport.entries[2]);
    expect(recorded).toMatchObject({
      level: 'warn',
      source: 'renderer',
      message: 'from the window',
    });
  });

  it('gives each transport only what its threshold lets through', () => {
    const logger = createLogger();
    const everything = recordingTransport('debug');
    const warnings = recordingTransport('warn');
    const off = recordingTransport('off');
    for (const transport of [everything, warnings, off]) {
      logger.addTransport(transport);
    }

    logger.debug('d');
    logger.info('i');
    logger.warn('w');
    logger.error('e');

    expect(everything.entries.map(({ message }) => message)).toEqual([
      'd',
      'i',
      'w',
      'e',
    ]);
    expect(warnings.entries.map(({ message }) => message)).toEqual(['w', 'e']);
    expect(off.entries).toEqual([]);
  });

  it('reads the threshold on every entry, so a transport changes it live', () => {
    const logger = createLogger();
    const transport = recordingTransport('off');
    logger.addTransport(transport);

    logger.info('dropped');
    transport.level = 'info';
    logger.info('kept');
    transport.level = 'error';
    logger.info('dropped again');

    expect(transport.entries.map(({ message }) => message)).toEqual(['kept']);
  });

  it('keeps indexing entries no transport took', () => {
    const logger = createLogger();
    const transport = recordingTransport('error');
    logger.addTransport(transport);
    logger.debug('skipped');
    logger.error('kept');
    expect(transport.entries[0]?.index).toBe(1);
  });

  it('detaches a transport', () => {
    const logger = createLogger();
    const transport = recordingTransport('debug');
    const detach = logger.addTransport(transport);
    logger.info('before');
    detach();
    logger.info('after');
    expect(transport.entries.map(({ message }) => message)).toEqual(['before']);
  });

  it('never lets a throwing transport silence the others', () => {
    const logger = createLogger();
    const broken: LogTransport = {
      level: 'debug',
      write() {
        throw new Error('disk on fire');
      },
    };
    const healthy = recordingTransport('debug');
    logger.addTransport(broken);
    logger.addTransport(healthy);
    expect(() => logger.error('still logged')).not.toThrow();
    expect(healthy.entries).toHaveLength(1);
  });
});

describe('createIpcTransport', () => {
  it('sends every entry, whatever its level, and keeps the recent ones', () => {
    const sent: LogEntry[] = [];
    const logger = createLogger();
    const transport = createIpcTransport({
      send: (entry) => sent.push(entry),
      limit: 2,
    });
    logger.addTransport(transport);

    logger.debug('one');
    logger.error('two');
    logger.info('three');

    expect(transport.level).toBe('debug');
    expect(sent.map(({ message }) => message)).toEqual(['one', 'two', 'three']);
    expect(transport.entries().map(({ message }) => message)).toEqual([
      'two',
      'three',
    ]);
  });

  it('answers the history as a copy', () => {
    const transport = createIpcTransport({ send: () => undefined });
    const history = transport.entries();
    transport.write({
      index: 0,
      time: 0,
      level: 'info',
      source: 'main',
      message: 'later',
    });
    expect(history).toEqual([]);
    expect(transport.entries()).toHaveLength(1);
  });
});

describe('createConsoleTransport', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('prints through the console method of the level, with time, level and source', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const debug = vi.spyOn(console, 'debug').mockImplementation(() => {});
    const logger = createLogger({
      now: () => new Date(2026, 9, 5, 14, 3, 27, 123).getTime(),
    });
    logger.addTransport(createConsoleTransport('debug'));

    logger.error('failed');
    logger.record('debug', 'detail', 'renderer');

    expect(error).toHaveBeenCalledWith('14:03:27.123 [error] failed');
    expect(debug).toHaveBeenCalledWith(
      '14:03:27.123 [debug] [renderer] detail'
    );
  });

  it('follows setLevel, off silencing it', () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    const logger = createLogger();
    const transport = createConsoleTransport('off');
    logger.addTransport(transport);

    logger.info('silent');
    transport.setLevel('info');
    logger.info('printed');

    expect(info).toHaveBeenCalledTimes(1);
    expect(transport.level).toBe('info');
  });

  it('formats a main entry without a source tag', () => {
    expect(
      formatConsoleLine({
        index: 0,
        time: new Date(2026, 0, 1, 9, 5, 0, 7).getTime(),
        level: 'warn',
        source: 'main',
        message: 'careful',
      })
    ).toBe('09:05:00.007 [warn] careful');
  });
});
