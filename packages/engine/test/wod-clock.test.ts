import { describe, expect, it } from 'vitest';
import { wodTimer } from '../src/activities/wod-timer.js';
import { benchmarkName, wodRecord } from '../src/activities/wod.js';
import { WOD_BENCHMARKS } from '../src/config/benchmarks-wod.js';
import { getExercise, setGround } from '../src/config/exercises.js';

describe('WOD clock', () => {
  it('counts up, down, per minute and in Tabata work and rest', () => {
    expect(wodTimer({ mode: 'stopwatch' }, 75)).toMatchObject({ displaySec: 75, done: false });
    expect(wodTimer({ mode: 'countdown', totalSec: 60 }, 61)).toMatchObject({ displaySec: 0, done: true });
    expect(wodTimer({ mode: 'emom', totalSec: 600, intervalSec: 60 }, 65)).toMatchObject({ round: 2, rounds: 10, displaySec: 55 });
    expect(wodTimer({ mode: 'tabata' }, 25)).toMatchObject({ round: 1, phase: 'rest', displaySec: 5 });
    expect(wodTimer({ mode: 'tabata' }, 240)).toMatchObject({ round: 8, done: true });
  });
});

describe('benchmark library', () => {
  it('names only benchmarks that earn records, with real exercises', () => {
    for (const b of WOD_BENCHMARKS) {
      expect(benchmarkName(b.name), b.name).not.toBeNull();
      for (const block of b.blocks) if (block.exerciseKey) expect(getExercise(block.exerciseKey), `${b.name}: ${block.exerciseKey}`).toBeDefined();
      expect(b.blocks.length).toBeLessThanOrEqual(30);
    }
  });

  it("uses the WOD's own time when the session was longer", () => {
    expect(wodRecord('Grace', { format: 'for_time', division: 'rx', timeSec: 95 }, null)?.value).toBe(95);
  });

  it('writes distance and calories', () => {
    expect(setGround({ distanceM: 500, calories: 20 })).toBe('500 m · 20 cal');
    expect(setGround({})).toBe('');
  });
});
