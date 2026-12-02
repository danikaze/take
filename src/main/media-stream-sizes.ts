import type { Bytes } from '@shared/types';

import { mediaFileKey } from './media-cache';
import type { createMediaCache } from './media-cache';

type StreamSizes = Readonly<Partial<Record<number, Bytes>>>;

function parseSizes(contents: string | undefined): StreamSizes | undefined {
  if (contents === undefined) return undefined;
  try {
    const value: unknown = JSON.parse(contents);
    if (!value || typeof value !== 'object' || Array.isArray(value))
      return undefined;
    if (
      Object.entries(value).every(
        ([key, bytes]: [string, unknown]) =>
          /^(0|[1-9][0-9]*)$/u.test(key) &&
          typeof bytes === 'number' &&
          Number.isSafeInteger(bytes) &&
          bytes >= 0
      )
    )
      return value as StreamSizes;
  } catch {
    // An unreadable entry can be rebuilt from the source.
  }
  return undefined;
}

/** Shares a scan among requests and reuses completed totals for unchanged files. */
export function createStreamSizeReader(
  scan: (
    path: string,
    signal: AbortSignal,
    onProgress: (sizes: StreamSizes) => void
  ) => Promise<StreamSizes | undefined>,
  onProgress: (path: string, sizes: StreamSizes) => void,
  cache: Pick<ReturnType<typeof createMediaCache>, 'read' | 'write'>
) {
  let active:
    | {
        path: string;
        version: string;
        signal: AbortSignal;
        cancel: AbortController;
        progress?: StreamSizes;
        result: Promise<StreamSizes | undefined>;
      }
    | undefined;

  return async function readSizes(
    path: string,
    openSignal: AbortSignal,
    startScan = true
  ): Promise<StreamSizes | undefined> {
    const version = await mediaFileKey(path);
    if (openSignal.aborted || version === undefined) return undefined;
    const cached = parseSizes(await cache.read(version));
    if (openSignal.aborted) return undefined;
    if (cached) {
      const currentVersion = await mediaFileKey(path);
      return !openSignal.aborted && currentVersion === version
        ? cached
        : undefined;
    }
    if (
      active?.path === path &&
      active.version === version &&
      !active.signal.aborted
    ) {
      if (active.progress) onProgress(path, active.progress);
      return active.result;
    }

    active?.cancel.abort();
    if (!startScan) return undefined;
    const cancel = new AbortController();
    const signal = AbortSignal.any([openSignal, cancel.signal]);
    const result = Promise.resolve()
      .then(() =>
        scan(path, signal, (sizes) => {
          if (!active || active.signal !== signal || signal.aborted) return;
          active.progress = sizes;
          onProgress(path, sizes);
        })
      )
      .then(async (sizes) => {
        if (!sizes || signal.aborted) return undefined;
        const currentVersion = await mediaFileKey(path);
        if (signal.aborted || currentVersion !== version) return undefined;
        await cache.write(version, JSON.stringify(sizes));
        if (signal.aborted) return undefined;
        return sizes;
      })
      .finally(() => {
        if (active?.signal === signal) active = undefined;
      });
    active = { path, version, signal, cancel, result };
    onProgress(path, {});
    return result;
  };
}
