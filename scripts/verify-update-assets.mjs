import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { argv } from 'node:process';
import { URL } from 'node:url';

import { load } from 'js-yaml';

const [directory] = argv.slice(2);
if (!directory) throw new Error('Expected the release assets directory');
const { version } = JSON.parse(
  await readFile(new URL('../package.json', import.meta.url), 'utf8')
);

for (const [manifest, artifact] of [
  ['latest.yml', `take-${version}-setup.exe`],
  ['latest-linux.yml', `take-${version}.AppImage`],
]) {
  const info = load(await readFile(join(directory, manifest), 'utf8'));
  const [file] = info.files ?? [];
  if (
    info.version !== version ||
    info.files?.length !== 1 ||
    file?.url !== artifact
  ) {
    throw new Error(
      `${manifest} must point to ${artifact} for version ${version}`
    );
  }

  const path = join(directory, artifact);
  const hash = createHash('sha512');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  if (
    hash.digest('base64') !== file.sha512 ||
    (await stat(path)).size !== file.size
  ) {
    throw new Error(
      `${manifest} has an incorrect checksum or size for ${artifact}`
    );
  }
}
