import { ageGrade, type AgeGradedResult } from '@ascensis/engine';
import type { Profile } from '../../generated/prisma/client.js';
import { toAthleteProfile } from './mappers.js';

/**
 * The age-graded equivalent of a stored result (A9), or null when the athlete
 * turned age grading off, has no birth year, or no adjustment applies.
 * Display only — never stored, never used for attributes, power or rank.
 */
export function ageGradedFor(
  profile: Profile,
  row: { typeKey: string; rawValue: number; measuredAt: Date; source: string; bodyweightKg?: number | null },
): AgeGradedResult | null {
  if (!profile.ageGrading) return null;
  if (row.source === 'self_reported' || row.source === 'milestone') return null;
  return ageGrade(row.typeKey, row.rawValue, {
    profile: toAthleteProfile(profile),
    source: row.source as never,
    bodyweightKg: row.bodyweightKg,
    asOf: row.measuredAt,
  });
}
