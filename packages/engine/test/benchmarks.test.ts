import { describe, expect, it } from 'vitest';
import { benchmarkLevel, benchmarkShapeMatch, type BenchmarkPair } from '../src/benchmarks/compare.js';
import { REALITY_HEROES } from '../src/edition/reality.js';

const KEYS = ['strength', 'endurance', 'speed', 'agility', 'mobility', 'explosiveness', 'coordination', 'recovery'] as const;
const hero = (key: string) => REALITY_HEROES.find((h) => h.key === key)!.attributes;
const pairs = (you: Partial<Record<(typeof KEYS)[number], number>>, benchmark: Record<string, number>): BenchmarkPair[] =>
  KEYS.map((k) => ({ you: you[k] ?? null, benchmark: benchmark[k] ?? 0 }));

describe('benchmark comparison', () => {
  it('needs four assessed attributes before matching shape', () => {
    expect(benchmarkShapeMatch(pairs({ strength: 40, endurance: 20, speed: 30 }, hero('brannoch')))).toBeNull();
    expect(benchmarkShapeMatch(pairs({ strength: 40, endurance: 20, speed: 30, explosiveness: 38 }, hero('brannoch')))).not.toBeNull();
  });

  it('separates a strength profile from an endurance one, whatever the level', () => {
    const lifter = { strength: 42, endurance: 18, speed: 24, agility: 22, mobility: 25, explosiveness: 36, coordination: 26, recovery: 30 };
    const weightlifter = benchmarkShapeMatch(pairs(lifter, hero('brannoch')))!;
    const marathoner = benchmarkShapeMatch(pairs(lifter, hero('ysolde')))!;
    expect(weightlifter).toBeGreaterThan(60);
    expect(marathoner).toBeLessThan(30);
  });

  it('reads a flat profile as an all-rounder', () => {
    const flat = { strength: 30, endurance: 31, speed: 30, agility: 29, mobility: 30, explosiveness: 31, coordination: 30, recovery: 30 };
    expect(benchmarkShapeMatch(pairs(flat, hero('oryn')))!).toBeGreaterThan(benchmarkShapeMatch(pairs(flat, hero('tavi')))!);
  });

  it('measures level as the share of the benchmark reached, capped per attribute', () => {
    expect(benchmarkLevel([{ you: 50, benchmark: 100 }, { you: 120, benchmark: 100 }, { you: null, benchmark: 100 }])).toBe(50);
    expect(benchmarkLevel([])).toBe(0);
  });
});
