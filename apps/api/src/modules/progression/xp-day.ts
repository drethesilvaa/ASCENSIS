import { getActivityType, xpDayMeter, type XpDayMeter } from '@ascensis/engine';
import type { PrismaService } from '../../common/prisma.service.js';

/** Today's XP against the daily caps, from the ledger (A5). */
export async function xpDayFor(prisma: PrismaService, userId: string, localDate: string): Promise<XpDayMeter> {
  const [byKind, day] = await Promise.all([
    prisma.xpEntry.groupBy({ by: ['sourceType'], where: { userId, localDate, sourceType: { in: ['activity', 'habit'] } }, _sum: { amount: true } }),
    prisma.activity.findMany({ where: { userId, localDate, deletedAt: null, status: 'accepted' }, select: { typeKey: true } }),
  ]);
  const sum = (k: string) => byKind.find((r) => r.sourceType === k)?._sum.amount ?? 0;
  return xpDayMeter({ activityXp: sum('activity'), lifestyleXp: sum('habit'), trainingSessions: day.filter((a) => getActivityType(a.typeKey)?.isTraining).length });
}
