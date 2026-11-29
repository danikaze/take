import { log } from '@main/logs';
import type {
  FfmpegBuild,
  FfmpegBuildCatalog,
  FfmpegDownload,
  FfmpegProvider,
} from '@shared/api';
import { compareFfmpegReleaseVersions } from '@shared/utils/ffmpeg-version';

const METADATA_TIMEOUT = 10_000;
const RIEDL_ORIGIN = 'https://ffmpeg.martin-riedl.de';
const STABLE_VERSION = /^\d+\.\d+(?:\.\d+)?$/;
const SHA256 = /^[a-f\d]{64}$/i;

type GitHubAsset = {
  name: string;
  size: number;
  browser_download_url: string;
  digest?: string | null;
};

type GitHubRelease = {
  tag_name: string;
  assets: GitHubAsset[];
};

type Archive = FfmpegDownload & {
  format: 'zip' | 'tar.xz';
  binaries: readonly ('ffmpeg' | 'ffprobe')[];
};

/** Main retains the archive recipe, so IPC can select a build only by ID. */
export type InstallableBuild = Omit<FfmpegBuild, 'downloads'> & {
  downloads: readonly Archive[];
};

type Catalog = Omit<FfmpegBuildCatalog, 'builds'> & {
  builds: readonly InstallableBuild[];
};

async function getMetadata(
  url: string,
  fetcher: typeof fetch
): Promise<Response> {
  const response = await fetcher(url, {
    signal: AbortSignal.timeout(METADATA_TIMEOUT),
    headers: { 'User-Agent': 'Take-FFmpeg-Installer' },
  }).catch((cause: unknown) => {
    throw new Error(`Could not fetch ${url}`, { cause });
  });
  if (!response.ok) {
    throw new Error(`${url} returned HTTP ${response.status}`);
  }
  return response;
}

function parseHash(value: string): string | undefined {
  const [hash] = value.trim().split(/\s+/);
  return hash && SHA256.test(hash) ? hash.toLowerCase() : undefined;
}

function build(
  provider: FfmpegProvider,
  flavor: string,
  version: string,
  downloads: readonly Archive[]
): InstallableBuild {
  const id = [provider, version, ...downloads.map(({ sha256 }) => sha256)].join(
    ':'
  );
  return { id, provider, flavor, version, downloads };
}

async function githubReleases(
  repo: string,
  endpoint: string,
  fetcher: typeof fetch
): Promise<GitHubRelease[]> {
  const response = await getMetadata(
    `https://api.github.com/repos/${repo}/releases${endpoint}`,
    fetcher
  );
  const data: unknown = await response.json();
  const releases = Array.isArray(data) ? data : [data];
  // Treat malformed or missing metadata as a lookup failure.
  return releases as GitHubRelease[];
}

async function githubArchive(
  repo: string,
  asset: GitHubAsset,
  assets: readonly GitHubAsset[],
  fetcher: typeof fetch
): Promise<Archive> {
  const url = new URL(asset.browser_download_url);
  // BtbN's historical owner URL redirects to FFmpeg-Builds.
  const prefixes =
    repo === 'FFmpeg-Builds/FFmpeg-Builds'
      ? [repo, 'BtbN/FFmpeg-Builds']
      : [repo];
  if (
    url.origin !== 'https://github.com' ||
    !prefixes.some((prefix) =>
      url.pathname.startsWith(`/${prefix}/releases/download/`)
    )
  ) {
    throw new Error('Unexpected GitHub release URL');
  }
  let sha256 = parseHash(asset.digest?.replace(/^sha256:/, '') ?? '');
  if (!sha256) {
    const checksums = assets.find(({ name }) => name === 'checksums.sha256');
    if (checksums) {
      const response = await getMetadata(
        new URL('checksums.sha256', url).href,
        fetcher
      );
      for (const line of (await response.text()).trim().split(/\r?\n/)) {
        const [hash, name] = line.trim().split(/\s+/);
        if (name?.replace(/^(\*|\.\/)+/, '') === asset.name) {
          sha256 = parseHash(hash ?? '');
          break;
        }
      }
    }
  }
  if (!sha256) {
    throw new Error(`No valid SHA-256 checksum was found for ${url.href}`);
  }
  return {
    url: url.href,
    sha256,
    size:
      Number.isSafeInteger(asset.size) && asset.size > 0
        ? asset.size
        : undefined,
    format: asset.name.endsWith('.zip') ? 'zip' : 'tar.xz',
    binaries: ['ffmpeg', 'ffprobe'],
  };
}

async function availableBuilds(
  provider: FfmpegProvider,
  pending: Promise<InstallableBuild>[]
): Promise<InstallableBuild[]> {
  const results = await Promise.allSettled(pending);
  return results.flatMap((result) => {
    if (result.status === 'fulfilled') {
      return [result.value];
    }
    log.warn(`Could not read an FFmpeg build from ${provider}:`, result.reason);
    return [];
  });
}

async function gyan(fetcher: typeof fetch): Promise<InstallableBuild[]> {
  const repo = 'GyanD/codexffmpeg';
  // Stable and nightly releases share the GitHub repository. Gyan provides
  // a dedicated redirect to the current stable tag.
  const stable = await getMetadata(
    'https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-github',
    fetcher
  );
  await stable.body?.cancel();
  const target = new URL(stable.url);
  const match = /^\/GyanD\/codexffmpeg\/releases\/tag\/([^/]+)$/.exec(
    target.pathname
  );
  const version = match?.[1];
  if (
    target.origin !== 'https://github.com' ||
    !version ||
    !STABLE_VERSION.test(version)
  ) {
    throw new Error('Gyan did not link to a stable release');
  }
  const [release] = await githubReleases(repo, `/tags/${version}`, fetcher);
  const assets = release?.assets ?? [];
  const asset = assets.find(
    ({ name }) => name === `ffmpeg-${version}-essentials_build.zip`
  );
  if (!asset) return [];
  return [
    build('Gyan', 'Essentials', version, [
      await githubArchive(repo, asset, assets, fetcher),
    ]),
  ];
}

async function btbn(
  platform: string,
  arch: string,
  fetcher: typeof fetch
): Promise<InstallableBuild[]> {
  const repo = 'FFmpeg-Builds/FFmpeg-Builds';
  const target = `${platform === 'win32' ? 'win' : 'linux'}${arch === 'arm64' ? 'arm' : ''}64`;
  const extension = platform === 'win32' ? 'zip' : 'tar.xz';
  const [release] = await githubReleases(repo, '/tags/latest', fetcher);
  const entries = (release?.assets ?? []).flatMap((asset) => {
    const match = /^ffmpeg-n(\d+\.\d+(?:\.\d+)?)-latest-/.exec(asset.name);
    const version = match?.[1];
    if (
      !version ||
      asset.name !==
        `ffmpeg-n${version}-latest-${target}-gpl-${version}.${extension}`
    ) {
      return [];
    }
    return [{ version, asset }];
  });
  return availableBuilds(
    'BtbN',
    entries.map(async ({ version, asset }) =>
      build('BtbN', 'Static GPL release branch', version, [
        await githubArchive(repo, asset, release?.assets ?? [], fetcher),
      ])
    )
  );
}

async function riedlArchive(
  url: string,
  binary: 'ffmpeg' | 'ffprobe',
  fetcher: typeof fetch
): Promise<Archive> {
  const [checksum, sizeResponse] = await Promise.all([
    getMetadata(`${url}.sha256`, fetcher),
    fetcher(url, {
      method: 'HEAD',
      signal: AbortSignal.timeout(METADATA_TIMEOUT),
    }).catch(() => undefined),
  ]);
  const sha256 = parseHash(await checksum.text());
  if (!sha256) {
    throw new Error(`Invalid SHA-256 checksum from ${url}.sha256`);
  }
  const length = sizeResponse?.ok
    ? Number(sizeResponse.headers.get('content-length'))
    : 0;
  return {
    url,
    sha256,
    size: Number.isSafeInteger(length) && length > 0 ? length : undefined,
    format: 'zip',
    binaries: [binary],
  };
}

async function riedl(
  platform: string,
  arch: string,
  fetcher: typeof fetch
): Promise<InstallableBuild[]> {
  const os = platform === 'darwin' ? 'macos' : 'linux';
  const target =
    arch === 'x64' ? 'amd64' : os === 'macos' ? 'arm64' : 'arm64v8';
  const response = await getMetadata(
    `${RIEDL_ORIGIN}/info/history/${os}/${target}/release`,
    fetcher
  );
  const html = await response.text();
  const pattern = new RegExp(
    `/info/detail/${os}/${target}/(\\d+_(\\d+\\.\\d+(?:\\.\\d+)?))(?=["'])`,
    'g'
  );
  const revisions = new Map<string, string>();
  for (const [, revision, version] of html.matchAll(pattern)) {
    if (revision && version && !revisions.has(version)) {
      revisions.set(version, revision);
    }
    if (revisions.size === 2) break;
  }
  return availableBuilds(
    'Martin Riedl',
    [...revisions].map(async ([version, revision]) => {
      const base = `${RIEDL_ORIGIN}/download/${os}/${target}/${revision}`;
      const downloads = await Promise.all([
        riedlArchive(`${base}/ffmpeg.zip`, 'ffmpeg', fetcher),
        riedlArchive(`${base}/ffprobe.zip`, 'ffprobe', fetcher),
      ]);
      return build('Martin Riedl', 'Static release', version, downloads);
    })
  );
}

function compareBuilds(left: FfmpegBuild, right: FfmpegBuild): number {
  const difference = compareFfmpegReleaseVersions(right.version, left.version);
  if (difference) {
    return difference;
  }
  if (left.provider === 'Gyan') {
    return right.provider === 'Gyan' ? 0 : -1;
  }
  return right.provider === 'Gyan' ? 1 : 0;
}

/** Looks up stable release builds for the platform and architecture of Take. */
export async function fetchFfmpegBuilds(
  platform: NodeJS.Platform,
  arch: string,
  fetcher = fetch
): Promise<Catalog> {
  const providers: [FfmpegProvider, Promise<InstallableBuild[]>][] = [];
  if (arch === 'x64' || arch === 'arm64') {
    if (platform === 'win32' && arch === 'x64') {
      providers.push(['Gyan', gyan(fetcher)]);
    }
    if (platform === 'win32' || platform === 'linux') {
      providers.push(['BtbN', btbn(platform, arch, fetcher)]);
    }
    if (platform === 'darwin' || platform === 'linux') {
      providers.push(['Martin Riedl', riedl(platform, arch, fetcher)]);
    }
  }
  const builds: InstallableBuild[] = [];
  const failures: FfmpegProvider[] = [];
  await Promise.all(
    providers.map(async ([provider, lookup]) => {
      log.info(
        `Looking up FFmpeg builds from ${provider} for ${platform}-${arch}`
      );
      try {
        const found = await lookup;
        if (found.length === 0) {
          log.warn(
            `No usable FFmpeg builds from ${provider} for ${platform}-${arch}`
          );
          failures.push(provider);
        } else {
          const versions = found
            .map(({ flavor, version }) => `${version} (${flavor})`)
            .join(', ');
          log.info(
            `FFmpeg builds from ${provider} for ${platform}-${arch}: ${versions}`
          );
        }
        builds.push(...found);
      } catch (error) {
        log.warn(
          `Could not retrieve FFmpeg builds from ${provider} for ${platform}-${arch}:`,
          error
        );
        failures.push(provider);
      }
    })
  );
  return { builds: builds.sort(compareBuilds), failures };
}
