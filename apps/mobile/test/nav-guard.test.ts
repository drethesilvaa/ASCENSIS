import { describe, expect, it } from 'vitest';
import { createNavGuard, navKey } from '../src/lib/navGuard';

describe('navGuard', () => {
  it('drops a repeat of the same navigation inside the window', () => {
    const go = createNavGuard(700);
    const key = navKey('push', ['/records']);
    expect(go(key, 1000)).toBe(true);
    expect(go(key, 1100)).toBe(false);
    expect(go(key, 1600)).toBe(false);
  });

  it('allows the same navigation again after the window', () => {
    const go = createNavGuard(700);
    const key = navKey('push', ['/records']);
    expect(go(key, 1000)).toBe(true);
    expect(go(key, 1800)).toBe(true);
  });

  it('lets different destinations through straight away', () => {
    const go = createNavGuard(700);
    expect(go(navKey('push', ['/records']), 1000)).toBe(true);
    expect(go(navKey('push', ['/power']), 1050)).toBe(true);
  });

  it('tells object hrefs with different params apart', () => {
    const a = navKey('push', [{ pathname: '/players/[id]', params: { id: '1' } }]);
    const b = navKey('push', [{ pathname: '/players/[id]', params: { id: '2' } }]);
    expect(a).not.toBe(b);
  });

  it('treats back taps as repeats too', () => {
    const go = createNavGuard(700);
    const key = navKey('back', []);
    expect(go(key, 1000)).toBe(true);
    expect(go(key, 1150)).toBe(false);
  });
});
