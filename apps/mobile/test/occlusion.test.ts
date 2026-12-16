import { describe, expect, it } from 'vitest';
import { cornerOcclusion, topOcclusion } from '../src/lib/occlusion';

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

describe('header controls beside a corner region', () => {
  const bubble = { x: 392, y: 20, width: 54, height: 137 };

  it('takes the right edge up to the bubble', () => {
    expect(cornerOcclusion([bubble], 466, 0)).toBe(74);
  });

  it('is zero without regions, on the left, or below the header row', () => {
    expect(cornerOcclusion([], 466, 62)).toBe(0);
    expect(cornerOcclusion([{ x: 0, y: 20, width: 40, height: 40 }], 466, 0)).toBe(0);
    expect(cornerOcclusion([{ ...bubble, y: 400 }], 466, 0)).toBe(0);
  });

  it('is zero when the region is already inside the safe area (Duo inner display, upright)', () => {
    expect(cornerOcclusion([{ x: 540, y: 16, width: 112, height: 54 }], 669, 82)).toBe(0);
  });
});
