import { describe, expect, it } from 'vitest';
import { compareVersions, updateState } from '../src/lib/appUpdate';

const store = 'https://apps.apple.com/app/id1';
const v = (version: string | null, build: string | null = '10') => ({ version, build });
const base = { latest: null, minimumSupported: null, storeUrl: store };

describe('compareVersions', () => {
  it('compares number by number', () => {
    expect(compareVersions('1.10.0', '1.9.3')).toBe(1);
    expect(compareVersions('1.2', '1.2.0')).toBe(0);
    expect(compareVersions('1.2.0', '1.2.1')).toBe(-1);
  });
});

describe('updateState: store versions', () => {
  it('shows nothing when up to date or nothing is configured', () => {
    expect(updateState(v('1.4.0'), { ...base, latest: '1.4.0' })).toEqual({ kind: 'none' });
    expect(updateState(v('1.4.0'), base)).toEqual({ kind: 'none' });
  });

  it('offers a newer version until that version is dismissed', () => {
    const info = { ...base, latest: '1.5.0', minimumSupported: '1.0.0' };
    expect(updateState(v('1.4.0'), info)).toEqual({ kind: 'available', version: '1.5.0', storeUrl: store, key: '1.5.0' });
    expect(updateState(v('1.4.0'), info, '1.5.0')).toEqual({ kind: 'none' });
    expect(updateState(v('1.4.0'), { ...info, latest: '1.6.0' }, '1.5.0').kind).toBe('available');
  });

  it('requires an update below the minimum, even if dismissed', () => {
    expect(updateState(v('1.0.9'), { ...base, latest: '1.5.0', minimumSupported: '1.1.0' }, '1.5.0')).toEqual({ kind: 'required', version: '1.5.0', storeUrl: store });
  });

  it('never prompts without a link or a readable installed version', () => {
    expect(updateState(v('1.0.0'), { latest: '2.0.0', minimumSupported: '2.0.0', storeUrl: null })).toEqual({ kind: 'none' });
    expect(updateState(v('unknown'), { ...base, latest: '2.0.0', minimumSupported: '2.0.0' })).toEqual({ kind: 'none' });
    expect(updateState(v(null), { ...base, latest: '2.0.0' })).toEqual({ kind: 'none' });
  });
});

describe('updateState: test builds', () => {
  const info = { ...base, latestBuild: { version: '1.0.0', buildNumber: 12 } };

  it('offers a higher build number of the same version', () => {
    expect(updateState(v('1.0.0', '10'), info)).toEqual({ kind: 'available', version: '1.0.0 (12)', storeUrl: store, key: '1.0.0(12)' });
  });

  it('stays quiet on the same or a newer build, and once dismissed', () => {
    expect(updateState(v('1.0.0', '12'), info).kind).toBe('none');
    expect(updateState(v('1.0.0', '13'), info).kind).toBe('none');
    expect(updateState(v('1.1.0', '5'), info).kind).toBe('none');
    expect(updateState(v('1.0.0', '10'), info, '1.0.0(12)').kind).toBe('none');
  });

  it('offers a build with a higher version even with a lower number', () => {
    expect(updateState(v('1.0.0', '40'), { ...base, latestBuild: { version: '1.1.0', buildNumber: 1 } }).kind).toBe('available');
  });

  it('ignores an unreadable build number', () => {
    expect(updateState(v('1.0.0', null), info).kind).toBe('none');
  });
});
