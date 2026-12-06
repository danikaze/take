import { readFile } from 'node:fs/promises';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { createTempDir } from './helpers/temp-dir';

const settings = vi.hoisted(() => ({
  readOpenSubtitlesConnection: vi.fn(),
  resolveCacheFolder: vi.fn(),
  writeOpenSubtitlesConnection: vi.fn(),
}));

vi.mock('@main/settings', () => settings);
vi.mock('@main/api/events', () => ({ emitApiEvent: vi.fn() }));
vi.mock('electron', () => ({
  app: { once: vi.fn(), getPreferredSystemLanguages: () => ['ja-JP'] },
  safeStorage: { isEncryptionAvailable: () => false },
}));

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
  vi.stubGlobal('__OPENSUBTITLES_API_KEY__', 'test-key');
  vi.stubGlobal('__APP_PRODUCT_NAME__', 'Take');
  vi.stubGlobal('__APP_VERSION__', '0.0.0');
  vi.stubGlobal('fetch', fetchMock);
  settings.readOpenSubtitlesConnection.mockReturnValue({
    username: 'example',
    password: Buffer.from('demo').toString('base64'),
    encrypted: false,
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('saves a Base64 fallback and sends one authenticated request for multiple languages', async () => {
  fetchMock
    .mockResolvedValueOnce(
      Response.json({ token: 'token', base_url: 'vip-api.opensubtitles.com' })
    )
    .mockResolvedValueOnce(
      Response.json({
        page: 2,
        total_pages: 3,
        data: [
          {
            attributes: {
              language: 'ja',
              release: 'Movie 2020 BluRay',
              fps: 23.976,
              hearing_impaired: true,
              files: [{ file_id: 7, file_name: 'movie.ja.srt' }],
            },
          },
        ],
      })
    );

  const { subtitleConnectionHandlers: provider } =
    await import('@main/api/subtitle-connections');
  await provider.save('example', 'demo');
  expect(settings.writeOpenSubtitlesConnection).toHaveBeenCalledWith(
    'example',
    'ZGVtbw==',
    false
  );
  expect(await provider.status()).toEqual({
    available: true,
    configured: true,
    username: 'example',
    language: 'ja',
  });
  expect(await provider.search('Movie 2020', ['ja', 'en'], 2)).toEqual({
    page: 2,
    totalPages: 3,
    matches: [
      {
        id: 7,
        name: 'movie.ja.srt',
        language: 'ja',
        release: 'Movie 2020 BluRay',
        fps: 23.976,
        hearingImpaired: true,
      },
    ],
  });
  expect(fetchMock).toHaveBeenNthCalledWith(
    2,
    'https://vip-api.opensubtitles.com/api/v1/subtitles?languages=en%2Cja&page=2&query=Movie+2020',
    expect.objectContaining({
      headers: expect.objectContaining({ Authorization: 'Bearer token' }),
    })
  );
});

it('reports invalid credentials without proceeding to search', async () => {
  fetchMock.mockResolvedValueOnce(Response.json({}, { status: 401 }));
  const { subtitleConnectionHandlers: provider } =
    await import('@main/api/subtitle-connections');
  await expect(provider.search('Movie', ['en'], 1)).rejects.toThrow(
    'username or password'
  );
  expect(fetchMock).toHaveBeenCalledOnce();
});

it('retries the issued file link without spending another download and skips later files when quota runs out', async () => {
  const cache = await createTempDir('subtitle-downloads');
  settings.resolveCacheFolder.mockReturnValue(cache);
  const srt = '1\n00:00:01,000 --> 00:00:02,000\nHello\n';
  fetchMock
    .mockResolvedValueOnce(Response.json({ token: 'token' }))
    .mockResolvedValueOnce(
      Response.json({
        link: 'https://www.opensubtitles.com/download/example',
        remaining: 0,
      })
    )
    .mockResolvedValueOnce(new Response(null, { status: 502 }))
    .mockResolvedValueOnce(new Response(srt));

  const { subtitleConnectionHandlers: provider } =
    await import('@main/api/subtitle-connections');
  const result = await provider.download(
    [
      { id: 1, name: 'movie.srt', language: 'en', fps: 25 },
      { id: 2, name: 'movie.srt', language: 'ja' },
    ],
    'batch-1'
  );
  expect(result).toMatchObject({
    files: [{ name: 'movie.eng.srt', container: 'srt', sourceFps: 25 }],
    downloadedIds: [1],
    failed: 1,
    quotaExhausted: true,
  });
  expect(await readFile(result.files[0]!.path, 'utf8')).toBe(srt);
  const { emitApiEvent } = await import('@main/api/events');
  expect(emitApiEvent).toHaveBeenCalledExactlyOnceWith(
    'subtitleConnections.downloadProgress',
    { requestId: 'batch-1', processed: 1, downloadedIds: [1] }
  );
  expect(fetchMock).toHaveBeenCalledTimes(4);
  expect(fetchMock.mock.calls[2]?.[0]).toBe(fetchMock.mock.calls[3]?.[0]);
});

it('distinguishes a DNS failure from a download quota response', async () => {
  fetchMock.mockRejectedValueOnce(
    new TypeError('fetch failed', {
      cause: { code: 'ENOTFOUND' },
    })
  );
  const { subtitleConnectionHandlers: provider } =
    await import('@main/api/subtitle-connections');
  await expect(provider.search('Movie', ['en'], 1)).rejects.toThrow(
    'Could not resolve the OpenSubtitles server'
  );
});

it('reports a redirect without forwarding OpenSubtitles credentials', async () => {
  fetchMock.mockResolvedValueOnce(
    Response.redirect('https://example.invalid/', 307)
  );
  const { subtitleConnectionHandlers: provider } =
    await import('@main/api/subtitle-connections');
  await expect(provider.search('Movie', ['en'], 1)).rejects.toThrow(
    'unexpected redirect (HTTP 307)'
  );
  expect(fetchMock).toHaveBeenCalledOnce();
});

it('follows a 301 to the canonical search URL with the existing session', async () => {
  const canonical =
    'https://api.opensubtitles.com/api/v1/subtitles?languages=en&query=movie';
  fetchMock
    .mockResolvedValueOnce(Response.json({ token: 'token' }))
    .mockResolvedValueOnce(Response.redirect(canonical, 301))
    .mockResolvedValueOnce(
      Response.json({ data: [], page: 1, total_pages: 0 })
    );
  const { subtitleConnectionHandlers: provider } =
    await import('@main/api/subtitle-connections');
  await expect(provider.search('Movie', ['en'], 1)).resolves.toEqual({
    matches: [],
    page: 1,
    totalPages: 0,
  });
  expect(fetchMock).toHaveBeenNthCalledWith(
    3,
    canonical,
    expect.objectContaining({
      method: 'GET',
      headers: expect.objectContaining({
        'Api-Key': 'test-key',
        'Authorization': 'Bearer token',
      }),
    })
  );
});

it('preserves the stored password when only the username changes', async () => {
  const stored = {
    username: 'example',
    password: 'stored-password',
    encrypted: true,
  };
  settings.readOpenSubtitlesConnection.mockReturnValue(stored);
  const { subtitleConnectionHandlers: provider } =
    await import('@main/api/subtitle-connections');
  await provider.save('new-name');
  expect(settings.writeOpenSubtitlesConnection).toHaveBeenCalledExactlyOnceWith(
    'new-name',
    stored.password,
    true
  );
});

it('reads the remaining allowance using the signed-in account', async () => {
  fetchMock
    .mockResolvedValueOnce(Response.json({ token: 'token' }))
    .mockResolvedValueOnce(Response.json({ data: { remaining_downloads: 7 } }));
  const { subtitleConnectionHandlers: provider } =
    await import('@main/api/subtitle-connections');
  await expect(provider.quota()).resolves.toEqual({ remaining: 7 });
  expect(fetchMock).toHaveBeenNthCalledWith(
    2,
    'https://api.opensubtitles.com/api/v1/infos/user',
    expect.objectContaining({
      headers: expect.objectContaining({ Authorization: 'Bearer token' }),
    })
  );
});

it('tests the saved credentials with a fresh login even when a session exists', async () => {
  fetchMock
    .mockResolvedValueOnce(Response.json({ token: 'old-token' }))
    .mockResolvedValueOnce(Response.json({ data: [], page: 1, total_pages: 0 }))
    .mockResolvedValueOnce(Response.json({ token: 'test-token' }))
    .mockResolvedValueOnce(Response.json({ data: { remaining_downloads: 5 } }))
    .mockResolvedValueOnce(Response.json({}, { status: 401 }));
  const { subtitleConnectionHandlers: provider } =
    await import('@main/api/subtitle-connections');
  await provider.search('Movie', ['en'], 1);
  await expect(provider.testConnection()).resolves.toEqual({ remaining: 5 });
  expect(fetchMock).toHaveBeenNthCalledWith(
    3,
    'https://api.opensubtitles.com/api/v1/login',
    expect.objectContaining({ method: 'POST' })
  );
  expect(fetchMock).toHaveBeenNthCalledWith(
    4,
    'https://api.opensubtitles.com/api/v1/infos/user',
    expect.objectContaining({
      headers: expect.objectContaining({ Authorization: 'Bearer test-token' }),
    })
  );
  await expect(provider.testConnection()).rejects.toThrow(
    'username or password'
  );
  expect(settings.writeOpenSubtitlesConnection).not.toHaveBeenCalled();
});
