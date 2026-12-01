import { stat } from 'node:fs/promises';

import type { Bytes } from '@shared/types';

type StreamSizes = Readonly<Partial<Record<number, Bytes>>>;

/** File identity and change times, including replacements at the same path. */
async function fileVersion(path: string): Promise<string | undefined> {
  const info = await stat(path, { bigint: true }).catch(() => undefined);
  if (!info?.isFile()) return undefined;
  return `${info.dev}:${info.ino}:${info.size}:${info.mtimeNs}:${info.ctimeNs}`;
}

/** Shares a scan among requests and reuses completed totals for unchanged files. */
export function createStreamSizeReader(
  scan: (
    path: string,
    signal: AbortSignal,
    onProgress: (sizes: StreamSizes) => void
  ) => Promise<StreamSizes | undefined>,
  onProgress: (path: string, sizes: StreamSizes) => void
) {
  const cache = new Map<string, { version: string; sizes: StreamSizes }>();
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
    const version = await fileVersion(path);
    if (openSignal.aborted) return undefined;

    const cached = cache.get(path);
    if (cached && cached.version === version) return cached.sizes;
    cache.delete(path);
    if (
      active?.path === path &&
      active.version === version &&
      !active.signal.aborted
    ) {
      if (active.progress) onProgress(path, active.progress);
      return active.result;
    }

    active?.cancel.abort();
    if (!startScan || version === undefined) return undefined;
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
        const currentVersion = await fileVersion(path);
        if (signal.aborted || currentVersion !== version) return undefined;
        cache.set(path, { version, sizes });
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
