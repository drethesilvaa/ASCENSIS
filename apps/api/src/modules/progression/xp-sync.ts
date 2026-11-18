import { ACTIVITY_LIMITS, computeDayXp, isBackdatedForXp, XP_RULES, XP_RULES_VERSION } from '@ascensis/engine';
import type { Prisma } from '../../generated/prisma/client.js';
import type { SyncContext } from './types.js';

/**
 * Rebuild the activity/habit XP entries of the given local dates from the
 * activities that currently exist on those dates.
 *
 * Replace-don't-patch is what makes edits and deletions correct: whatever
 * happened to the day's activities, the ledger for that day ends up exactly
 * equal to what the rules say the remaining activities are worth.
 */
export async function syncActivityXp(ctx: SyncContext, dates: readonly string[], rediscovery: Record<string, number>): Promise<void> {
  for (const date of new Set(dates)) {
    const awards = computeDayXp({ activities: ctx.activities.filter((a) => a.localDate === date), profile: ctx.profile, rediscovery });
    await ctx.tx.xpEntry.deleteMany({ where: { userId: ctx.userId, localDate: date, sourceType: { in: ['activity', 'habit'] } } });
    if (awards.length === 0) continue;
    let habitIndex = 0;
    await ctx.tx.xpEntry.createMany({
      data: awards.map((a) => ({
        userId: ctx.userId,
        amount: a.amount,
        sourceType: a.kind,
        // One activity can earn several habit rewards (e.g. meals logged + water target).
        sourceId: a.kind === 'activity' ? a.activityId : `${a.activityId}:${habitIndex++}`,
        localDate: date,
        reason: a.reason,
        detail: { ...a.detail, activityId: a.activityId } as Prisma.InputJsonValue,
        rulesVersion: XP_RULES_VERSION,
      })),
    });
  }
}

/**
 * Recompute which record entries were personal bests at the time, for the
 * given keys, and return the local dates whose flags changed.
 *
 * The first entry for a key is a baseline, not a record: a record means
 * beating something.
 */
export async function recomputeRecords(ctx: Pick<SyncContext, 'tx' | 'userId'>, keys: readonly string[]): Promise<string[]> {
  const changedDates = new Set<string>();
  for (const key of new Set(keys)) {
    const entries = await ctx.tx.recordEntry.findMany({
      where: { userId: ctx.userId, key, activity: { deletedAt: null, status: 'accepted' } },
      orderBy: [{ achievedAt: 'asc' }, { id: 'asc' }],
    });
    let best: number | null = null;
    for (const entry of entries) {
      const beats = best !== null && (entry.better === 'higher' ? entry.value > best : entry.value < best);
      if (best === null || beats) best = entry.value;
      if (entry.isRecord !== beats) {
        await ctx.tx.recordEntry.update({ where: { id: entry.id }, data: { isRecord: beats } });
        changedDates.add(entry.localDate);
      }
    }
    // Entries whose activity is no longer counted cannot hold a record.
    const stale = await ctx.tx.recordEntry.findMany({
      where: { userId: ctx.userId, key, isRecord: true, activity: { OR: [{ deletedAt: { not: null } }, { status: { not: 'accepted' } }] } },
      select: { id: true, localDate: true },
    });
    if (stale.length > 0) {
      await ctx.tx.recordEntry.updateMany({ where: { id: { in: stale.map((s) => s.id) } }, data: { isRecord: false } });
      for (const s of stale) changedDates.add(s.localDate);
    }
  }
  return [...changedDates];
}

/** Rebuild personal-record XP for the given dates (at most two paid records per day). */
export async function syncRecordXp(ctx: SyncContext, dates: readonly string[]): Promise<void> {
  for (const date of new Set(dates)) {
    await ctx.tx.xpEntry.deleteMany({ where: { userId: ctx.userId, localDate: date, sourceType: 'record' } });
    const records = await ctx.tx.recordEntry.findMany({
      where: { userId: ctx.userId, localDate: date, isRecord: true, activity: { deletedAt: null, status: 'accepted' } },
      include: { activity: { select: { createdAt: true, startedAt: true, source: true } } },
      orderBy: [{ achievedAt: 'asc' }, { id: 'asc' }],
    });
    // Same anti-backdating rule as activity XP.
    const payable = records.filter(
      (r) => !isBackdatedForXp(r.activity.source, (r.activity.createdAt.getTime() - r.activity.startedAt.getTime()) / 86_400_000, ACTIVITY_LIMITS.xpBackdateDays),
    );
    const paid = payable.slice(0, XP_RULES.personalRecord.maxPerDay);
    if (paid.length === 0) continue;
    await ctx.tx.xpEntry.createMany({
      data: paid.map((r) => ({
        userId: ctx.userId,
        amount: XP_RULES.personalRecord.xp,
        sourceType: 'record' as const,
        sourceId: r.id,
        localDate: date,
        reason: `Personal record: ${r.label}`,
        detail: { key: r.key, value: r.value, unit: r.unit, activityId: r.activityId } as Prisma.InputJsonValue,
        rulesVersion: XP_RULES_VERSION,
      })),
    });
  }
}

export async function totalXp(ctx: Pick<SyncContext, 'tx' | 'userId'>): Promise<number> {
  const sum = await ctx.tx.xpEntry.aggregate({ where: { userId: ctx.userId }, _sum: { amount: true } });
  return sum._sum.amount ?? 0;
}
