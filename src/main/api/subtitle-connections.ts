import { randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  utimes,
  writeFile,
} from 'node:fs/promises';
import { join } from 'node:path';

import { app, safeStorage } from 'electron';

import { parseSrt } from '@main/ffmpeg';
import {
  readOpenSubtitlesConnection,
  readSetting,
  resolveCacheFolder,
  writeOpenSubtitlesConnection,
} from '@main/settings';
import type {
  SubtitleConnectionsApi,
  SubtitleQuota,
} from '@shared/api/subtitle-connections';
import { STREAM_LANGUAGE_TAGS } from '@shared/media/stream-languages';
import { fileStem } from '@shared/utils/file-path';

import { emitApiEvent } from './events';

declare const __OPENSUBTITLES_API_KEY__: string | undefined;
declare const __APP_PRODUCT_NAME__: string;
declare const __APP_VERSION__: string;

const apiKey = __OPENSUBTITLES_API_KEY__?.trim();
export const openSubtitlesAvailable = !!apiKey;
const apiHosts = ['api.opensubtitles.com', 'vip-api.opensubtitles.com'];
const apiBase = 'https://api.opensubtitles.com/api/v1';
const apiRedirectStatuses = [301, 302, 303, 307, 308];
const maxApiRedirects = 4;
const maxSubtitleBytes = 10 * 1024 * 1024;
type Session = { token: string; base: string };
let session: Promise<Session> | undefined;
let downloadDirectory: Promise<string> | undefined;
let cacheQueue: Promise<unknown> = Promise.resolve();

function withSubtitleCache<T>(operation: () => Promise<T>): Promise<T> {
  const pending = cacheQueue.then(operation);
  cacheQueue = pending.catch(() => undefined);
  return pending;
}

function subtitlePool(): string {
  return join(resolveCacheFolder(), 'opensubtitles');
}

type CachedSubtitles = Map<number, { path: string; lastUsed: number }>;

async function readSubtitlePool(root: string): Promise<CachedSubtitles> {
  const files = await readdir(root, { withFileTypes: true }).catch(() => []);
  const cache: CachedSubtitles = new Map();
  for (const file of files) {
    const match = /^([1-9]\d*) - .+\.srt$/.exec(file.name);
    if (!match || !file.isFile()) continue;
    const id = Number(match[1]);
    if (!Number.isSafeInteger(id)) continue;
    const path = join(root, file.name);
    const info = await stat(path).catch(() => undefined);
    if (info?.size) cache.set(id, { path, lastUsed: info.mtimeMs });
  }
  return cache;
}

async function trimSubtitlePool(cache: CachedSubtitles): Promise<number[]> {
  const limit = readSetting('subtitleCacheMaxFiles');
  const oldest = [...cache].sort(([, a], [, b]) => a.lastUsed - b.lastUsed);
  for (const [id, { path }] of oldest.slice(
    0,
    Math.max(0, cache.size - limit)
  )) {
    try {
      await rm(path, { force: true });
      cache.delete(id);
    } catch {
      // Retry cleanup on the next search or batch.
    }
  }
  return [...cache.keys()];
}

async function storeSubtitle(
  root: string,
  id: number,
  title: string,
  content: Buffer,
  cache: CachedSubtitles
): Promise<void> {
  const path = join(root, `${id} - ${title.slice(0, 60).trim()}.srt`);
  const temporary = join(root, `.${randomUUID()}.tmp`);
  try {
    await mkdir(root, { recursive: true });
    await writeFile(temporary, content, { flag: 'wx' });
    await rename(temporary, path);
    cache.set(id, { path, lastUsed: Date.now() });
  } catch {
    await rm(temporary, { force: true }).catch(() => undefined);
  }
}

function getDownloadDirectory(): Promise<string> {
  downloadDirectory ??= (async () => {
    const root = subtitlePool();
    await mkdir(root, { recursive: true });
    const directory = await mkdtemp(join(root, 'session-'));
    app.once('will-quit', () => {
      try {
        rmSync(directory, { recursive: true, force: true });
      } catch {
        // An open file handle can delay cleanup on Windows.
      }
    });
    return directory;
  })().catch((error: unknown) => {
    downloadDirectory = undefined;
    throw error;
  });
  return downloadDirectory;
}

class ProviderError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}

function connectionError(error: unknown): string {
  if (error instanceof Error && error.name === 'TimeoutError') {
    return 'OpenSubtitles did not respond within 15 seconds. Try again.';
  }
  const cause = error instanceof Error ? error.cause : undefined;
  const code =
    cause && typeof cause === 'object' && 'code' in cause
      ? cause.code
      : undefined;
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') {
    return 'Could not resolve the OpenSubtitles server. Check your DNS or network connection.';
  }
  if (
    typeof code === 'string' &&
    /^(?:ERR_TLS_|CERT_|SELF_SIGNED_|UNABLE_TO_VERIFY_|DEPTH_ZERO_)/.test(code)
  ) {
    return 'Could not verify the OpenSubtitles server certificate. Check your network or proxy.';
  }
  return typeof code === 'string' &&
    /^(?:E[A-Z0-9_]+|UND_ERR_[A-Z0-9_]+)$/.test(code)
    ? `Could not connect to OpenSubtitles (${code}). Try again.`
    : 'Could not connect to OpenSubtitles. Try again.';
}

async function request<T>(
  base: string,
  path: string,
  body?: object,
  token?: string
): Promise<T> {
  if (!apiKey) throw new Error('The OpenSubtitles application key is missing.');
  const options: RequestInit = {
    method: body ? 'POST' : 'GET',
    headers: {
      'Api-Key': apiKey,
      'User-Agent': `${__APP_PRODUCT_NAME__} v${__APP_VERSION__}`,
      'Accept': 'application/json',
      ...(body && { 'Content-Type': 'application/json' }),
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body && JSON.stringify(body),
    redirect: 'manual',
    signal: AbortSignal.timeout(15000),
  };
  let url = base + path;
  let response: Response;
  for (let redirects = 0; ; redirects++) {
    try {
      response = await fetch(url, options);
    } catch (error) {
      throw new Error(connectionError(error), { cause: error });
    }
    if (!apiRedirectStatuses.includes(response.status)) break;

    const location = response.headers.get('location');
    const target = location ? URL.parse(location, url) : null;
    await response.body?.cancel().catch(() => undefined);
    if (
      !target ||
      target.protocol !== 'https:' ||
      !apiHosts.includes(target.host) ||
      target.username ||
      target.password ||
      !target.pathname.startsWith('/api/v1/') ||
      (body && response.status === 303)
    ) {
      throw new Error(
        `OpenSubtitles returned an unexpected redirect (HTTP ${response.status}).`
      );
    }
    if (redirects >= maxApiRedirects) {
      throw new Error('OpenSubtitles redirected the request too many times.');
    }
    url = target.href;
  }
  if (!response.ok) {
    const messages: Record<number, string> = {
      401: 'OpenSubtitles rejected the username or password.',
      403: 'OpenSubtitles refused access. Check the connection settings and application key.',
      406: 'The OpenSubtitles download allowance has been used.',
      429: 'OpenSubtitles rate limit reached. Wait a moment and try again.',
    };
    throw new ProviderError(
      messages[response.status] ??
        `OpenSubtitles returned HTTP ${response.status}.`,
      response.status
    );
  }
  return (await response.json()) as T;
}

async function login(): Promise<Session> {
  const credentials = readOpenSubtitlesConnection();
  if (!credentials?.username || !credentials.password)
    throw new Error('Configure your OpenSubtitles account first.');
  let password: string;
  try {
    const bytes = Buffer.from(credentials.password, 'base64');
    password = credentials.encrypted
      ? safeStorage.decryptString(bytes)
      : bytes.toString('utf8');
  } catch {
    throw new ProviderError('Enter your OpenSubtitles password again.', 401);
  }
  const result = await request<{ token: string; base_url?: string }>(
    apiBase,
    '/login',
    { username: credentials.username, password }
  );
  const host = result.base_url ?? 'api.opensubtitles.com';
  if (!result.token || !apiHosts.includes(host)) {
    throw new Error('OpenSubtitles returned an invalid login response.');
  }
  return { token: result.token, base: `https://${host}/api/v1` };
}

function sessionForRequests(): Promise<Session> {
  if (session) return session;
  const pending = login().catch((error: unknown) => {
    if (session === pending) session = undefined;
    throw error;
  });
  session = pending;
  return pending;
}

async function authenticated<T>(path: string, body?: object): Promise<T> {
  const current = sessionForRequests();
  const { base, token } = await current;
  try {
    return await request<T>(base, path, body, token);
  } catch (error) {
    if (!(error instanceof ProviderError) || error.status !== 401) throw error;
    if (session === current) session = undefined;
    const renewed = await sessionForRequests();
    return await request<T>(renewed.base, path, body, renewed.token);
  }
}

type UserInfo = { data: { remaining_downloads: number } };

function parseQuota(result: UserInfo): SubtitleQuota {
  const remaining = result.data?.remaining_downloads;
  if (!Number.isSafeInteger(remaining) || remaining < 0) {
    throw new Error('OpenSubtitles returned an invalid download allowance.');
  }
  return { remaining };
}

function validLanguage(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z]{2,3}(?:-[a-z]{2})?$/i.test(value);
}

async function downloadContent(link: string): Promise<Buffer> {
  if (new URL(link).protocol !== 'https:')
    throw new Error('Invalid subtitle download link.');
  const response = await fetch(link, { signal: AbortSignal.timeout(15000) });
  if (!response.ok || !response.body)
    throw new Error('Could not fetch the subtitle file.');
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = response.body.getReader();
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > maxSubtitleBytes)
        throw new Error('Subtitle file is too large.');
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  const content = Buffer.concat(chunks);
  if (!parseSrt(content.toString('utf8')).length) {
    throw new Error('OpenSubtitles returned an invalid SRT file.');
  }
  return content;
}

export const subtitleConnectionHandlers: SubtitleConnectionsApi = {
  async status() {
    const credentials = readOpenSubtitlesConnection();
    return {
      available: !!apiKey,
      username: credentials?.username ?? '',
      configured: !!(credentials?.username && credentials.password),
      language: new Intl.Locale(
        app.getPreferredSystemLanguages()[0] || app.getLocale() || 'en'
      ).language,
    };
  },

  async quota() {
    const result = await authenticated<UserInfo>('/infos/user');
    return parseQuota(result);
  },

  async testConnection() {
    const { base, token } = await login();
    const result = await request<UserInfo>(
      base,
      '/infos/user',
      undefined,
      token
    );
    return parseQuota(result);
  },

  async save(username, password) {
    if (!apiKey)
      throw new Error('The OpenSubtitles application key is missing.');
    if (
      typeof username !== 'string' ||
      !username.trim() ||
      username.length > 512 ||
      (password !== undefined &&
        (typeof password !== 'string' || !password || password.length > 1024))
    ) {
      throw new Error('Enter an OpenSubtitles username and password.');
    }
    if (password === undefined) {
      const saved = readOpenSubtitlesConnection();
      if (!saved?.password) throw new Error('Enter an OpenSubtitles password.');
      writeOpenSubtitlesConnection(
        username.trim(),
        saved.password,
        saved.encrypted
      );
      session = undefined;
      return;
    }
    const encrypted =
      safeStorage.isEncryptionAvailable() &&
      (process.platform !== 'linux' ||
        safeStorage.getSelectedStorageBackend() !== 'basic_text');
    const data = encrypted
      ? safeStorage.encryptString(password)
      : Buffer.from(password, 'utf8');
    writeOpenSubtitlesConnection(
      username.trim(),
      data.toString('base64'),
      encrypted
    );
    session = undefined;
  },

  async search(query, languages, page) {
    if (
      typeof query !== 'string' ||
      !query.trim() ||
      query.length > 1024 ||
      !Array.isArray(languages) ||
      !languages.length ||
      languages.length > 200 ||
      !languages.every(validLanguage) ||
      !Number.isSafeInteger(page) ||
      page < 1
    ) {
      throw new Error('Enter a search name and select at least one language.');
    }
    const params = new URLSearchParams({
      languages: [...new Set(languages)].sort().join(','),
      ...(page > 1 && { page: String(page) }),
      query: query.trim(),
    });
    const result = await authenticated<{
      data: {
        attributes: {
          language: string;
          release?: string;
          fps?: number;
          hearing_impaired?: boolean;
          files: { file_id: number; file_name: string }[];
        };
      }[];
      page: number;
      total_pages: number;
    }>(`/subtitles?${params}`);
    const cachedIds = new Set(
      await withSubtitleCache(async () =>
        trimSubtitlePool(await readSubtitlePool(subtitlePool()))
      )
    );
    return {
      matches: result.data.flatMap(({ attributes }) =>
        attributes.files.map(({ file_id: id, file_name: name }) => ({
          id,
          name,
          language: attributes.language,
          ...(cachedIds.has(id) && { cached: true }),
          ...(typeof attributes.release === 'string' &&
            attributes.release.trim() && {
              release: attributes.release.trim(),
            }),
          ...(typeof attributes.fps === 'number' &&
            Number.isFinite(attributes.fps) &&
            attributes.fps > 0 && {
              fps: attributes.fps,
            }),
          ...(attributes.hearing_impaired === true && {
            hearingImpaired: true,
          }),
        }))
      ),
      page: result.page,
      totalPages: result.total_pages,
    };
  },

  async download(matches, requestId) {
    if (
      typeof requestId !== 'string' ||
      !requestId ||
      requestId.length > 64 ||
      !Array.isArray(matches) ||
      !matches.length ||
      !matches.every(
        (match) =>
          match &&
          Number.isSafeInteger(match.id) &&
          match.id > 0 &&
          typeof match.name === 'string' &&
          validLanguage(match.language)
      )
    )
      throw new Error('Select subtitle files to download.');

    return withSubtitleCache(async () => {
      const root = subtitlePool();
      const cache = await readSubtitlePool(root);
      const files: Awaited<
        ReturnType<SubtitleConnectionsApi['download']>
      >['files'] = [];
      const downloadedIds: number[] = [];
      let processed = 0;
      let quota: SubtitleQuota | undefined;
      let quotaExhausted = false;
      let downloadError: ProviderError | undefined;
      for (const match of matches) {
        let link: string | undefined;
        let content: Buffer | undefined;
        const cached = cache.get(match.id);
        if (cached) {
          content = await readFile(cached.path).catch(() => undefined);
          if (content?.length) {
            const now = new Date();
            await utimes(cached.path, now, now).catch(() => undefined);
            cached.lastUsed = now.getTime();
          } else {
            content = undefined;
            cache.delete(match.id);
          }
        }
        for (
          let attempt = 0;
          !content &&
          (link || !quotaExhausted) &&
          !downloadError &&
          attempt <= 3;
          attempt++
        ) {
          try {
            if (!link) {
              const result = await authenticated<{
                link: string;
                remaining?: number;
                reset_time_utc?: string;
              }>('/download', { file_id: match.id, sub_format: 'srt' });
              link = result.link;
              if (
                result.remaining !== undefined &&
                Number.isSafeInteger(result.remaining) &&
                result.remaining >= 0
              ) {
                const resetAt = result.reset_time_utc;
                quota = {
                  remaining: result.remaining,
                  ...(resetAt &&
                    Number.isFinite(Date.parse(resetAt)) && { resetAt }),
                };
              }
              quotaExhausted = result.remaining === 0;
            }
            content = await downloadContent(link);
            break;
          } catch (error) {
            if (error instanceof ProviderError && error.status === 406) {
              quota = { ...quota, remaining: 0 };
              quotaExhausted = true;
              break;
            }
            if (
              error instanceof ProviderError &&
              [401, 403].includes(error.status)
            ) {
              downloadError = error;
              break;
            }
            if (attempt < 3)
              await new Promise((resolve) =>
                setTimeout(resolve, 500 * (attempt + 1))
              );
          }
        }
        if (content) {
          try {
            const code = match.language.toLowerCase().split('-')[0]!;
            const tag = STREAM_LANGUAGE_TAGS[code] ?? code;
            const stem = fileStem(match.name)
              .replace(/[^\p{L}\p{N} ._()-]/gu, '_')
              .trim()
              .slice(0, 140);
            const name = `${stem || 'Subtitle'}.${tag}.srt`;
            if (
              !cache.has(match.id) &&
              readSetting('subtitleCacheMaxFiles') > 0
            ) {
              await storeSubtitle(
                root,
                match.id,
                stem || 'Subtitle',
                content,
                cache
              );
            }
            const directory = await getDownloadDirectory();
            const path = join(
              await mkdtemp(join(directory, 'subtitle-')),
              name
            );
            await writeFile(path, content, { flag: 'wx' });
            const fps = match.fps;
            files.push({
              name,
              path,
              container: 'srt',
              ...(typeof fps === 'number' && Number.isFinite(fps) && fps > 0
                ? { sourceFps: fps }
                : {}),
            });
            downloadedIds.push(match.id);
          } catch {
            // A failed write leaves the other selected subtitles eligible to stage.
          }
        }
        processed++;
        emitApiEvent('subtitleConnections.downloadProgress', {
          requestId,
          processed,
          downloadedIds: [...downloadedIds],
        });
      }
      const cachedIds = await trimSubtitlePool(cache);
      if (!files.length && downloadError) throw downloadError;
      return {
        files,
        downloadedIds,
        cachedIds,
        failed: matches.length - files.length,
        quota,
        quotaExhausted: quotaExhausted && files.length < matches.length,
      };
    });
  },
};
