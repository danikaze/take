import type { Bytes } from '@shared/types';

import { spawnBinary } from './spawn-binary';

/** Counts stored packet bytes and attachment payloads in one demuxing pass. */
export async function readStreamSizes(
  ffprobe: string,
  path: string,
  signal: AbortSignal,
  onProgress: (sizes: Readonly<Record<number, Bytes>>) => void
): Promise<Readonly<Record<number, Bytes>> | undefined> {
  const sizes: Record<number, Bytes> = {};
  let lastUpdate = -Infinity;
  let readError = false;
  await spawnBinary(
    ffprobe,
    [
      '-v',
      'error',
      '-show_packets',
      '-show_streams',
      '-show_entries',
      'packet=stream_index,size:stream=index,codec_type,extradata_size:stream_tags=:stream_disposition=',
      '-of',
      'compact',
      '-i',
      path,
    ],
    {
      signal,
      timeout: 10 * 60_000,
      onStdout(line) {
        const packet = /^packet\|stream_index=(\d+)\|size=(\d+)(?:\||$)/.exec(
          line
        );
        if (packet) {
          const index = Number(packet[1]);
          const firstPacket = sizes[index] === undefined;
          sizes[index] = (sizes[index] ?? 0) + Number(packet[2]);
          const now = performance.now();
          if (firstPacket || now - lastUpdate >= 250) {
            lastUpdate = now;
            onProgress({ ...sizes });
          }
          return;
        }

        const stream = /^stream\|index=(\d+)(?:\||$)/.exec(line);
        if (stream) {
          const index = Number(stream[1]);
          const payload =
            /\|codec_type=attachment\|extradata_size=(\d+)(?:\||$)/.exec(line);
          sizes[index] = payload ? Number(payload[1]) : (sizes[index] ?? 0);
        }
      },
      onStderr() {
        readError = true;
      },
    }
  );
  return readError ||
    Object.values(sizes).some((size) => !Number.isSafeInteger(size))
    ? undefined
    : sizes;
}
