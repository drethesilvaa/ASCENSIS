import { describe, expect, it } from 'vitest';
import { topOcclusion } from '../src/lib/occlusion';

describe('system regions outside the safe area', () => {
  it('is zero when the system reserves nothing', () => {
    expect(topOcclusion([], 678)).toBe(0);
  });

  it('reaches to the bottom of a corner status bubble (iPhone Duo outer display)', () => {
    expect(topOcclusion([{ x: 392, y: 20, width: 54, height: 137 }], 678)).toBe(157);
  });

  it('takes the lowest of several regions near the top', () => {
    expect(topOcclusion([{ x: 0, y: 10, width: 40, height: 30 }, { x: 392, y: 20, width: 54, height: 137 }], 678)).toBe(157);
  });

  it('ignores regions further down the screen', () => {
    expect(topOcclusion([{ x: 0, y: 400, width: 466, height: 40 }], 678)).toBe(0);
  });
});
