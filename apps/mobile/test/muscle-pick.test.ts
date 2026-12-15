import { describe, expect, it } from 'vitest';
import { cycleMuscle, emptyPick, isStuck, roleOf } from '../src/lib/musclePick';

describe('muscle picking', () => {
  it('cycles off, main, helping, off', () => {
    let p = emptyPick();
    p = cycleMuscle(p, 'chest');
    expect(roleOf(p, 'chest')).toBe('primary');
    p = cycleMuscle(p, 'chest');
    expect(roleOf(p, 'chest')).toBe('secondary');
    p = cycleMuscle(p, 'chest');
    expect(roleOf(p, 'chest')).toBeNull();
  });

  it('puts a muscle straight to helping once four are main', () => {
    let p = emptyPick();
    for (const k of ['chest', 'shoulders', 'triceps', 'biceps'] as const) p = cycleMuscle(p, k);
    p = cycleMuscle(p, 'abs');
    expect(p.primary).toHaveLength(4);
    expect(roleOf(p, 'abs')).toBe('secondary');
  });

  it('lets a main muscle go off when helping is full, and blocks only a new one', () => {
    let p = emptyPick();
    for (const k of ['chest', 'shoulders', 'triceps', 'biceps'] as const) p = cycleMuscle(p, k);
    for (const k of ['forearms', 'upper_back', 'lower_back', 'abs', 'glutes', 'quads', 'hamstrings', 'calves'] as const) p = cycleMuscle(p, k);
    expect(p.secondary).toHaveLength(8);
    expect(isStuck(p, 'chest')).toBe(false);
    expect(roleOf(cycleMuscle(p, 'chest'), 'chest')).toBeNull();
  });
});
