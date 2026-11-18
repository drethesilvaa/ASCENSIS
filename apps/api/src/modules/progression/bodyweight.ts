import { getAssessmentType, scoreAssessment } from '@ascensis/engine';
import type { Tx } from '../../common/prisma.service.js';
import { toAthleteProfile } from './mappers.js';

/**
 * Bodyweight in force at an instant (A8, report D12): the latest logged entry
 * at or before it, else the earliest entry, else the profile's current value. Results that are scored
 * relative to bodyweight use this, so a lift from March is scored against
 * March's weight.
 */
export async function weightAt(tx: Tx, userId: string, at: Date, fallback: number | null | undefined): Promise<number | null> {
  const entry = await tx.bodyweightEntry.findFirst({ where: { userId, measuredAt: { lte: at } }, orderBy: { measuredAt: 'desc' }, select: { kg: true } });
  if (entry) return entry.kg;
  // Before the history begins, the earliest known weight is the best estimate.
  const earliest = await tx.bodyweightEntry.findFirst({ where: { userId }, orderBy: { measuredAt: 'asc' }, select: { kg: true } });
  return earliest?.kg ?? fallback ?? null;
}

/**
 * Re-score bodyweight-relative results measured on or after `from` (until the
 * next entry, if any) after the history changed. Status and source are kept;
 * only the bodyweight used, the normalised value and the score change.
 * Returns the number of results re-scored.
 */
export async function rescoreFrom(tx: Tx, userId: string, from: Date): Promise<number> {
  const profile = await tx.profile.findUniqueOrThrow({ where: { userId } });
  const next = await tx.bodyweightEntry.findFirst({ where: { userId, measuredAt: { gt: from } }, orderBy: { measuredAt: 'asc' }, select: { measuredAt: true } });
  const rows = await tx.assessment.findMany({ where: { userId, deletedAt: null, milestoneId: null, measuredAt: { gte: from, ...(next ? { lt: next.measuredAt } : {}) } } });
  let changed = 0;
  for (const row of rows) {
    const def = getAssessmentType(row.typeKey);
    if (def?.normalize !== 'per_bodyweight') continue;
    const bodyweightKg = await weightAt(tx, userId, row.measuredAt, profile.bodyweightKg);
    if (bodyweightKg === row.bodyweightKg) continue;
    const scored = scoreAssessment(row.typeKey, row.rawValue, { profile: toAthleteProfile(profile), source: row.source, bodyweightKg: bodyweightKg ?? undefined });
    if (!scored.ok || scored.score === undefined) continue;
    await tx.assessment.update({ where: { id: row.id }, data: { bodyweightKg, normalizedValue: scored.normalizedValue, score: scored.score } });
    changed++;
  }
  return changed;
}
