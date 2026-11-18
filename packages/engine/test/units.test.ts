import { describe, expect, it } from 'vitest';
import { distanceUnitHint, kgFrom, kgTo, kmFrom, kmTo, metresFrom, paceTo, resolveUnits, weightUnitHint } from '../src/index.js';

describe('units', () => {
  it('resolves the unit system with per-quantity overrides', () => {
    expect(resolveUnits({ units: 'metric' })).toEqual({ weight: 'kg', distance: 'km', swim: 'm' });
    expect(resolveUnits({ units: 'imperial' })).toEqual({ weight: 'lb', distance: 'mi', swim: 'yd' });
    // A UK runner: metric lifts, miles on the road.
    expect(resolveUnits({ units: 'metric', distanceUnit: 'mi' })).toEqual({ weight: 'kg', distance: 'mi', swim: 'm' });
    expect(resolveUnits({ units: 'imperial', swimUnit: 'm', weightUnit: 'bogus' })).toEqual({ weight: 'lb', distance: 'mi', swim: 'm' });
  });

  it('converts both ways without drift', () => {
    expect(kgFrom(225, 'lb')).toBeCloseTo(102.06, 2);
    expect(kgTo(kgFrom(315, 'lb'), 'lb')).toBeCloseTo(315, 9);
    expect(kmFrom(26.2, 'mi')).toBeCloseTo(42.165, 2);
    expect(kmTo(5, 'mi')).toBeCloseTo(3.107, 3);
    expect(metresFrom(100, 'yd')).toBeCloseTo(91.44, 2);
    expect(kgFrom(80, 'kg')).toBe(80);
    expect(paceTo(300, 'mi')).toBeCloseTo(482.8, 1);
  });

  it('asks "did you mean miles?" for a mile race entered as km', () => {
    expect(distanceUnitHint(13.1, 'km')?.suggested).toBe('mi');
    expect(distanceUnitHint(26.2, 'km')?.suggested).toBe('mi');
    expect(distanceUnitHint(12, 'km')).toBeNull();
    expect(distanceUnitHint(42.2, 'mi')?.suggested).toBe('km');
    // 5 and 10 miles are real race distances too: no hint.
    expect(distanceUnitHint(10, 'mi')).toBeNull();
  });

  it('flags an impossible pace in miles', () => {
    // 8 "miles" in 40 minutes = 3:06/km — elite but possible; 8 in 25 min is not.
    expect(distanceUnitHint(8, 'mi', 40 * 60)).toBeNull();
    expect(distanceUnitHint(8, 'mi', 25 * 60)?.suggested).toBe('km');
  });

  it('flags a lift that only makes sense in pounds', () => {
    expect(weightUnitHint(405, 'kg')?.suggested).toBe('lb');
    expect(weightUnitHint(200, 'kg')).toBeNull();
    expect(weightUnitHint(405, 'lb')).toBeNull();
  });
});
