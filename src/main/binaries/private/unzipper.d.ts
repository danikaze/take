declare module 'unzipper' {
  import type { Readable } from 'node:stream';

  export const Open: {
    file(path: string): Promise<{
      files: {
        path: string;
        type: string;
        stream(): Readable;
      }[];
    }>;
  };
}
