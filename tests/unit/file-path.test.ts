import { describe, expect, it } from 'vitest';

import {
  fileBaseName,
  fileExtension,
  fileStem,
  siblingFilePath,
} from '@shared/utils/file-path';

describe('fileBaseName', () => {
  it('returns the last segment for either separator style', () => {
    expect(fileBaseName('/media/sample.mkv')).toBe('sample.mkv');
    expect(fileBaseName('C:\\media\\sample.mkv')).toBe('sample.mkv');
  });

  it('returns a bare name unchanged', () => {
    expect(fileBaseName('sample.mkv')).toBe('sample.mkv');
  });
});

describe('fileStem', () => {
  it('drops only the last extension', () => {
    expect(fileStem('sample.eng.srt')).toBe('sample.eng');
    expect(fileStem('/media/sample.mkv')).toBe('sample');
  });

  it('keeps names without an extension, and dotfiles, whole', () => {
    expect(fileStem('README')).toBe('README');
    expect(fileStem('.env')).toBe('.env');
  });
});

describe('fileExtension', () => {
  it('returns the last extension without the dot', () => {
    expect(fileExtension('sample.eng.srt')).toBe('srt');
    expect(fileExtension('C:\\media\\sample.MKV')).toBe('MKV');
  });

  it('returns an empty string for no extension, and for dotfiles', () => {
    expect(fileExtension('README')).toBe('');
    expect(fileExtension('.env')).toBe('');
  });
});

describe('siblingFilePath', () => {
  it('replaces the last segment, preserving the separator style', () => {
    expect(siblingFilePath('/media/sample.mkv', 'sample.eng.srt')).toBe(
      '/media/sample.eng.srt'
    );
    expect(siblingFilePath('C:\\media\\sample.mkv', 'sample.edited.mkv')).toBe(
      'C:\\media\\sample.edited.mkv'
    );
  });

  it('returns just the name for a bare-name path', () => {
    expect(siblingFilePath('sample.mkv', 'sample.eng.srt')).toBe(
      'sample.eng.srt'
    );
  });
});
