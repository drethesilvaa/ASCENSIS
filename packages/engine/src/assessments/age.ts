/**
 * Age grading (A9, report F07 / I05 / D03).
 *
 * Kept strictly separate from the raw score: the raw score is what the result
 * is worth against the open tables and is what attributes, power and rank use.
 * The age-graded score answers "what would this be worth for an athlete in
 * their prime?" and is shown beside it, and used by masters leaderboards.
 *
 * ⚠ PLACEHOLDER FACTORS — NOT REVIEWED. Shapes follow the public World Masters
 * Athletics road-running age factors (endurance, sprint) and the McCulloch /
 * Foster coefficients used in masters and junior powerlifting (strength),
 * smoothed into piecewise-linear curves by family. They must be reviewed by a
 * coach or sports scientist with the benchmark tables before launch
 * (docs/STATUS.md "Suggested next steps" #2).
 */
import { getAssessmentType, type AssessmentTypeDef } from '../config/assessments.js';

import { clamp } from '../util/math.js';
import { scoreAssessment, type ScoreContext } from './score.js';

export const AGE_GRADING_VERSION = '0.1-unreviewed';

export type AgeFamily = 'endurance' | 'sprint' | 'strength' | 'general' | 'none';

/**
 * Performance retained at an age, relative to the open peak (1 = no decline).
 * [age, factor] points, interpolated linearly; constant outside the range.
 */
const CURVES: Record<Exclude<AgeFamily, 'none'>, readonly (readonly [number, number])[]> = {
  // ≈ WMA road 10 km, men: ~0.75 %/year from 35, steeper after 70.
  endurance: [[35, 1], [40, 0.962], [45, 0.925], [50, 0.887], [55, 0.85], [60, 0.812], [65, 0.775], [70, 0.737], [75, 0.69], [80, 0.635], [85, 0.57], [90, 0.49]],
  // ≈ WMA 100 m: later onset, then faster.
  sprint: [[30, 1], [35, 0.985], [40, 0.955], [45, 0.925], [50, 0.893], [55, 0.86], [60, 0.826], [65, 0.79], [70, 0.75], [75, 0.705], [80, 0.655], [85, 0.6], [90, 0.53]],
  // Inverse of McCulloch (masters) and Foster (juniors) coefficients.
  strength: [[14, 0.81], [15, 0.85], [16, 0.885], [17, 0.926], [18, 0.96], [20, 1], [40, 1], [45, 0.952], [50, 0.885], [55, 0.826], [60, 0.763], [65, 0.699], [70, 0.637], [75, 0.571], [80, 0.5], [85, 0.44], [90, 0.39]],
  // Mobility, agility and other physical tests: a gentle decline.
  general: [[35, 1], [45, 0.96], [55, 0.91], [65, 0.85], [75, 0.78], [85, 0.7], [90, 0.66]],
};

export function ageFamilyOf(def: AssessmentTypeDef): AgeFamily {
  if (def.inputKind === 'rating' || def.unit === 'rating' || def.unit === 'level') return 'none';
  const keys = def.indicators.map((i) => i.key);
  if (keys.some((k) => k.startsWith('core.strength'))) return 'strength';
  if (keys.some((k) => k === 'core.speed.acceleration' || k === 'core.speed.max_sprint' || k === 'core.speed.repeated_sprint')) return 'sprint';
  if (keys.some((k) => k.startsWith('core.endurance') || k === 'core.speed.sustained')) return 'endurance';
  if (keys.some((k) => k.startsWith('core.'))) return 'general';
  return 'none';
}

/** Age in whole years on a date (by birth year, as the profile stores only the year). */
export function ageAt(birthYear: number | null | undefined, asOf: string | Date): number | null {
  if (!birthYear) return null;
  const year = typeof asOf === 'string' ? Number(asOf.slice(0, 4)) : asOf.getUTCFullYear();
  const age = year - birthYear;
  return age >= 0 && age < 130 ? age : null;
}

function curveAt(curve: readonly (readonly [number, number])[], age: number): number {
  if (age <= curve[0]![0]) return curve[0]![1];
  for (let i = 1; i < curve.length; i++) {
    const [a1, f1] = curve[i]!;
    if (age <= a1) {
      const [a0, f0] = curve[i - 1]!;
      return f0 + ((f1 - f0) * (age - a0)) / (a1 - a0);
    }
  }
  return curve[curve.length - 1]![1];
}

/** Fraction of open-peak performance expected at `age` for a test (1 = no adjustment). */
export function ageFactor(typeKey: string, age: number | null): number {
  const def = getAssessmentType(typeKey);
  if (!def || age === null) return 1;
  const family = ageFamilyOf(def);
  if (family === 'none') return 1;
  // Endurance and sprint juniors are not graded up: young athletes are scored on the open tables.
  if (age < 18 && family !== 'strength') return 1;
  return clamp(curveAt(CURVES[family], age), 0.3, 1);
}

export interface AgeGradedResult {
  age: number;
  factor: number;
  /** The raw value converted to its open-age equivalent. */
  gradedValue: number;
  /** Score of the graded value on the open tables. */
  gradedScore: number;
  bracket: AgeBracket;
  version: string;
}

/**
 * The age-graded equivalent of a result. Null when no adjustment applies (no
 * birth year, a rating, or an age with factor 1). Never replaces the raw score.
 */
export function ageGrade(typeKey: string, rawValue: number, ctx: ScoreContext & { asOf: string | Date }): AgeGradedResult | null {
  const def = getAssessmentType(typeKey);
  const age = ageAt(ctx.profile.birthYear, ctx.asOf);
  if (!def || age === null) return null;
  const factor = ageFactor(typeKey, age);
  if (factor >= 0.9995) return null;
  // Higher-is-better results are scaled up; times are scaled down.
  const gradedValue = def.better === 'higher' ? rawValue / factor : rawValue * factor;
  // Keep within the test's bounds so an extreme grade cannot be rejected as implausible.
  const bounded = clamp(gradedValue, def.bounds.min, def.bounds.max);
  const scored = scoreAssessment(typeKey, bounded, { ...ctx, source: ctx.source });
  if (!scored.ok || scored.score === undefined) return null;
  return { age, factor: Math.round(factor * 1000) / 1000, gradedValue: Math.round(bounded * 100) / 100, gradedScore: scored.score, bracket: ageBracket(ctx.profile.birthYear, ctx.asOf)!, version: AGE_GRADING_VERSION };
}

// ───────────────────────── Brackets (handoff H3) ─────────────────────────

export interface AgeBracket {
  /** 'u18', 'open', 'm35', 'm40' … 'm80' (80 and over). */
  key: string;
  label: string;
  minAge: number;
  maxAge: number | null;
}

/**
 * Leaderboard age bracket for an athlete (handoff H3 → Track B, B12).
 * Under 18 · Open (18–34) · masters in five-year bands from 35 · 80+.
 */
export function ageBracket(birthYear: number | null | undefined, asOf: string | Date = new Date()): AgeBracket | null {
  const age = ageAt(birthYear, asOf);
  if (age === null) return null;
  if (age < 18) return { key: 'u18', label: 'Under 18', minAge: 0, maxAge: 17 };
  if (age < 35) return { key: 'open', label: 'Open', minAge: 18, maxAge: 34 };
  if (age >= 80) return { key: 'm80', label: '80+', minAge: 80, maxAge: null };
  const min = Math.floor(age / 5) * 5;
  return { key: `m${min}`, label: `${min}–${min + 4}`, minAge: min, maxAge: min + 4 };
}

/** Every bracket, in order, for filters. */
export const AGE_BRACKETS: readonly AgeBracket[] = [
  { key: 'u18', label: 'Under 18', minAge: 0, maxAge: 17 },
  { key: 'open', label: 'Open', minAge: 18, maxAge: 34 },
  ...[35, 40, 45, 50, 55, 60, 65, 70, 75].map((min) => ({ key: `m${min}`, label: `${min}–${min + 4}`, minAge: min, maxAge: min + 4 })),
  { key: 'm80', label: '80+', minAge: 80, maxAge: null },
];

