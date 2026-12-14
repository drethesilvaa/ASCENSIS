import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service.js';

export interface InfluencerStats {
  /** Accounts that used the code, including accounts deleted since. */
  signups: number;
  signupsLast30Days: number;
  /** Of those, accounts that verified their email. */
  verified: number;
  /** Of those, accounts that finished setting up their profile. */
  setUp: number;
  /** Of those, accounts that ever made a store purchase (not comps), deleted accounts included. */
  paidEver: number;
  /** Of those, accounts deleted since. They still count above. */
  deleted: number;
  /** Of those, live accounts that logged at least one workout in the last 30 days. */
  activeLast30Days: number;
  /** Of those, live accounts that have paid and have a store subscription right now (free trials don't count). */
  payingNow: number;
  /** Taps on the creator's store link, by where they were sent. Approximate. */
  linkTaps: { ios: number; android: number; web: number };
  /** Sign-ups per week for the last 8 weeks, oldest first. `week` is the Monday (UTC). */
  weekly: { week: string; signups: number }[];
  /**
   * What a payout is based on: accounts that finished setting up and were
   * still there 30 days later. Each account counts once, in the month (UTC)
   * its 30 days ended. Last 6 months, newest first; the current month so far.
   */
  payable: { month: string; count: number }[];
  /** Set up, still inside their 30 days: payable later unless deleted first. */
  payableOnHold: number;
}

/** Days after setup before an account counts towards a payout. */
export const PAYABLE_HOLD_DAYS = 30;
const PAYABLE_MONTHS = 6;

const DAY = 24 * 60 * 60 * 1000;

/** Monday 00:00 UTC of the week containing `date`. */
const weekStart = (date: Date): Date => {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d;
};

/**
 * Totals per creator. Counts only, never who: neither creators nor their report
 * pages can see which accounts used their code. Built on Referral rows, which
 * outlive deleted accounts, so a follower who signed up or paid keeps counting.
 */
@Injectable()
export class ReferralsService {
  constructor(private readonly prisma: PrismaService) {}

  async stats(influencerId: string, now = new Date()): Promise<InfluencerStats> {
    const referred = { influencerId };
    const since30 = new Date(now.getTime() - 30 * DAY);
    const firstWeek = new Date(weekStart(now).getTime() - 7 * 7 * DAY);
    const firstMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (PAYABLE_MONTHS - 1), 1));
    const hold = PAYABLE_HOLD_DAYS * DAY;
    const [taps, signups, signupsLast30Days, verified, setUp, paidEver, deleted, activeLast30Days, payingNow, recent, setUps] = await Promise.all([
      this.prisma.influencer.findUnique({ where: { id: influencerId }, select: { iosTaps: true, androidTaps: true, webTaps: true } }),
      this.prisma.referral.count({ where: referred }),
      this.prisma.referral.count({ where: { ...referred, createdAt: { gte: since30 } } }),
      this.prisma.referral.count({ where: { ...referred, verifiedAt: { not: null } } }),
      this.prisma.referral.count({ where: { ...referred, setUpAt: { not: null } } }),
      this.prisma.referral.count({ where: { ...referred, firstPaidAt: { not: null } } }),
      this.prisma.referral.count({ where: { ...referred, accountDeletedAt: { not: null } } }),
      this.prisma.referral.count({ where: { ...referred, user: { activities: { some: { deletedAt: null, startedAt: { gte: since30 } } } } } }),
      this.prisma.referral.count({ where: { ...referred, firstPaidAt: { not: null }, user: { entitlements: { some: { source: 'store', OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] } } } } }),
      this.prisma.referral.findMany({ where: { ...referred, createdAt: { gte: firstWeek } }, select: { createdAt: true } }),
      this.prisma.referral.findMany({ where: { ...referred, setUpAt: { gte: new Date(firstMonth.getTime() - hold) } }, select: { setUpAt: true, accountDeletedAt: true } }),
    ]);
    const months = Array.from({ length: PAYABLE_MONTHS }, (_, i) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1)).toISOString().slice(0, 7));
    const payableBy = new Map(months.map((m) => [m, 0]));
    let payableOnHold = 0;
    for (const r of setUps) {
      const due = new Date(r.setUpAt!.getTime() + hold);
      // Deleted before the 30 days were up: never payable (the usual sign of a throwaway account).
      if (r.accountDeletedAt && r.accountDeletedAt < due) continue;
      if (due > now) payableOnHold++;
      else {
        const month = due.toISOString().slice(0, 7);
        if (payableBy.has(month)) payableBy.set(month, payableBy.get(month)! + 1);
      }
    }
    const payable = months.map((month) => ({ month, count: payableBy.get(month)! }));
    const weekly = Array.from({ length: 8 }, (_, i) => ({ week: new Date(firstWeek.getTime() + i * 7 * DAY).toISOString().slice(0, 10), signups: 0 }));
    for (const { createdAt } of recent) {
      const index = Math.floor((weekStart(createdAt).getTime() - firstWeek.getTime()) / (7 * DAY));
      if (weekly[index]) weekly[index].signups++;
    }
    const linkTaps = { ios: taps?.iosTaps ?? 0, android: taps?.androidTaps ?? 0, web: taps?.webTaps ?? 0 };
    return { signups, signupsLast30Days, verified, setUp, paidEver, deleted, activeLast30Days, payingNow, linkTaps, weekly, payable, payableOnHold };
  }
}
