import { describe, expect, it } from 'vitest';
import { ageBracket, ageFactor, ageGrade, AGE_BRACKETS } from '../src/assessments/age.js';
import { scoreAssessment } from '../src/assessments/score.js';
import { MALE_80 } from './helpers.js';

const at = '2026-11-10';
const ofAge = (age: number) => ({ ...MALE_80, birthYear: 2026 - age });

describe('age grading (A9)', () => {
  it('leaves athletes in their prime and ratings untouched', () => {
    expect(ageFactor('run_5k', 30)).toBe(1);
    expect(ageGrade('run_5k', 25 * 60, { profile: ofAge(30), source: 'standardized_test', asOf: at })).toBeNull();
    expect(ageGrade('run_5k', 25 * 60, { profile: { ...MALE_80, birthYear: null }, source: 'standardized_test', asOf: at })).toBeNull();
  });

  it('grades a 60-year-old 5 K up, without touching the raw score', () => {
    const ctx = { profile: ofAge(60), source: 'standardized_test' as const };
    const raw = scoreAssessment('run_5k', 25 * 60, ctx);
    const graded = ageGrade('run_5k', 25 * 60, { ...ctx, asOf: at })!;
    expect(graded.factor).toBeCloseTo(0.812, 3);
    expect(graded.gradedValue).toBeLessThan(25 * 60);
    expect(graded.gradedScore).toBeGreaterThan(raw.score!);
    expect(graded.bracket.key).toBe('m60');
  });

  it('grades strength up for masters and juniors, and declines monotonically with age', () => {
    expect(ageFactor('e1rm_squat', 16)).toBeLessThan(1);
    const f = [40, 50, 60, 70, 80].map((a) => ageFactor('e1rm_squat', a));
    expect(f[0]).toBe(1);
    for (let i = 1; i < f.length; i++) expect(f[i]!).toBeLessThan(f[i - 1]!);
    // Juniors are not graded on endurance tables.
    expect(ageFactor('run_5k', 15)).toBe(1);
  });

  it('assigns leaderboard brackets (handoff H3)', () => {
    expect(ageBracket(2010, at)?.key).toBe('u18');
    expect(ageBracket(1995, at)?.key).toBe('open');
    expect(ageBracket(1986, at)).toMatchObject({ key: 'm40', label: '40–44' });
    expect(ageBracket(1940, at)?.key).toBe('m80');
    expect(ageBracket(null, at)).toBeNull();
    expect(AGE_BRACKETS.map((b) => b.key)).toContain('m75');
  });
});
