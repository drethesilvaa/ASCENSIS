import { ConflictException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env.js';
import { PrismaService, type Tx } from '../../common/prisma.service.js';
import type { EntitlementSource, PaidFeature } from '../../generated/prisma/client.js';

/** What can be bought: Coach and Organisations (professionals) and Pro (athletes). */
export type SellableFeature = Exclude<PaidFeature, 'challenges'>;
export const PAID_FEATURES: readonly SellableFeature[] = ['coach', 'organisations', 'pro'];

/**
 * Free limits that Pro removes, applied only while PRO_ENFORCED is on (docs/plan/pro-and-lifetime.md).
 * Here, not in the app, so they can change without an app release. Over-limit items stay usable;
 * only adding a new one is refused. Nothing is ever deleted.
 */
export const FREE_LIMITS = {
  historyDays: 60,
  activeRivalries: 2,
  activeChallengesCreated: 1,
  guildsJoined: 3,
  guildsCreated: 1,
  savedRoutes: 10,
  progressPhotos: 10,
  practiceGamesPerDay: 3,
} as const;
export type FreeLimitKey = keyof typeof FREE_LIMITS;

/** What each limit counts, for the message. English; the app shows its own translated text by `limit`. */
const LIMIT_MESSAGE: Record<FreeLimitKey, (n: number) => string> = {
  historyDays: (n) => `Free accounts see the last ${n} days.`,
  activeRivalries: (n) => `Free accounts can run ${n} rivalries at once. Finish one, or get Ascensis Pro for unlimited rivalries.`,
  activeChallengesCreated: (n) => `Free accounts can run ${n} challenge they created at once. Wait for it to end, or get Ascensis Pro to create more.`,
  guildsJoined: (n) => `Free accounts can be in ${n} guilds. Leave one, or get Ascensis Pro to join more.`,
  guildsCreated: (n) => `Free accounts can lead ${n} guild. Get Ascensis Pro to found more.`,
  savedRoutes: (n) => `Free accounts can save ${n} routes. Remove one, or get Ascensis Pro for unlimited routes.`,
  progressPhotos: (n) => `Free accounts can keep ${n} progress photos. Remove one, or get Ascensis Pro for unlimited photos.`,
  practiceGamesPerDay: (n) => `Free accounts can play ${n} practice games a day. The daily puzzle is always free. Get Ascensis Pro for unlimited practice.`,
};

/** Features that are Pro only (not a count). Same refusal shape as the limits, with `limit` naming the feature. */
export type ProOnlyFeature = 'stickers' | 'leaderboardFilters' | 'export';
const PRO_ONLY_MESSAGE: Record<ProOnlyFeature, string> = {
  stickers: 'The sticker book and pinned stickers are part of Ascensis Pro.',
  leaderboardFilters: 'Leaderboard filters are part of Ascensis Pro. Friends and the global board stay free.',
  export: 'Exporting sessions as CSV or GPX is part of Ascensis Pro. Your full data export (Settings → Data) is always free.',
};

/** Refused: Pro-only feature (409 `pro_limit`, like the limits, so older builds show the message). */
export const proOnly = (feature: ProOnlyFeature) =>
  new ConflictException({ code: 'pro_limit', feature: 'pro', limit: feature, max: 0, message: PRO_ONLY_MESSAGE[feature] });

/**
 * Refused because of a free limit. 409 (not 402) so app builds without Pro show the message
 * instead of opening a paywall they don't have; new builds read `code` and offer Pro.
 */
export const proLimitReached = (limit: FreeLimitKey) =>
  new ConflictException({ code: 'pro_limit', feature: 'pro', limit, max: FREE_LIMITS[limit], message: LIMIT_MESSAGE[limit](FREE_LIMITS[limit]) });

export interface FeatureAccess {
  feature: SellableFeature;
  active: boolean;
  /**
   * 'staff' for admins; 'comp' for free grants (creators, partners); 'store' for subscribers.
   * Pro only: 'plan' when it comes with an active Coach or Organisations plan; 'open' while PRO_ENFORCED is off.
   */
  source: EntitlementSource | 'staff' | 'plan' | 'open' | null;
  expiresAt: string | null;
  /** Pro bought once (store, no expiry). */
  lifetime?: boolean;
  /** Pro bought through the store and renewing: the app warns before a Lifetime purchase so nobody pays twice. */
  storeSubscription?: boolean;
  /** No access, and the plan can't be bought yet (billing not enforced): the app says "coming soon". */
  comingSoon: boolean;
}

export interface EntitlementSummary {
  enforced: boolean;
  proEnforced: boolean;
  /** End of the Founder's Lifetime offer while it runs, else null. The price always comes from the store. */
  founderLifetimeUntil: string | null;
  /** The free limits, or null while Pro isn't enforced (no limits). */
  freeLimits: typeof FREE_LIMITS | null;
  features: Record<SellableFeature, FeatureAccess>;
}

@Injectable()
export class EntitlementsService {
  constructor(private readonly prisma: PrismaService, private readonly config: ConfigService<Env, true>) {}

  /**
   * Whether the plans are on sale in the stores. While off, nobody can buy a plan: only
   * admins and people given free access (creators, partners) can use Coach or start an
   * organisation, and everyone else is told the plans are coming soon.
   */
  get enforced(): boolean {
    return this.config.get('BILLING_ENFORCED', { infer: true });
  }

  /** Whether Pro is on sale. While off, everyone counts as Pro and no free limit applies. */
  get proEnforced(): boolean {
    return this.config.get('PRO_ENFORCED', { infer: true });
  }

  get founderLifetimeUntil(): string | null {
    const until = this.config.get('LIFETIME_FOUNDER_UNTIL', { infer: true });
    return until && new Date(until) > new Date() ? new Date(until).toISOString() : null;
  }

  async summary(user: { id: string; role: string }): Promise<EntitlementSummary> {
    const enforced = this.enforced;
    const proEnforced = this.proEnforced;
    const staff = user.role === 'ADMIN';
    const rows = staff ? [] : await this.prisma.entitlement.findMany({
      where: { userId: user.id, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
      orderBy: { expiresAt: { sort: 'desc', nulls: 'first' } },
    });
    const features = Object.fromEntries(PAID_FEATURES.map((feature): [SellableFeature, FeatureAccess] => {
      if (staff) return [feature, { feature, active: true, source: 'staff', expiresAt: null, comingSoon: false }];
      if (feature === 'pro') return [feature, proAccess(rows, proEnforced)];
      const row = rows.find((r) => r.feature === feature);
      return [feature, { feature, active: !!row, source: row?.source ?? null, expiresAt: row?.expiresAt?.toISOString() ?? null, comingSoon: !row && !enforced }];
    })) as Record<SellableFeature, FeatureAccess>;
    return { enforced, proEnforced, founderLifetimeUntil: this.founderLifetimeUntil, freeLimits: proEnforced ? FREE_LIMITS : null, features };
  }

  /**
   * Whether a free limit applies to this user: Pro is on sale and they don't have it.
   * Callers count only when this is true, so Pro users cost no extra query.
   */
  async limited(user: { id: string; role: string }): Promise<boolean> {
    return this.proEnforced && !(await this.has(user, 'pro'));
  }

  /** Throws `pro_limit` when adding one more would pass the free limit. `count` runs only for limited users. */
  async assertFreeLimit(user: { id: string; role: string }, limit: Exclude<FreeLimitKey, 'historyDays'>, count: () => Promise<number>): Promise<void> {
    if (!(await this.limited(user))) return;
    if ((await count()) >= FREE_LIMITS[limit]) throw proLimitReached(limit);
  }

  /**
   * Same check while holding a transaction-scoped per-user advisory lock.
   * Callers must perform the limited create/join in the same transaction.
   */
  async assertFreeLimitLocked(tx: Tx, user: { id: string; role: string }, limit: Exclude<FreeLimitKey, 'historyDays'>, count: () => Promise<number>): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${user.id}, 0))`;
    if (!this.proEnforced || user.role === 'ADMIN') return;
    const pro = await tx.entitlement.findFirst({
      where: { userId: user.id, feature: { in: ['pro', 'coach', 'organisations'] }, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
      select: { id: true },
    });
    if (!pro && (await count()) >= FREE_LIMITS[limit]) throw proLimitReached(limit);
  }

  /** Throws `pro_limit` for a Pro-only feature when this user is limited. */
  async assertPro(user: { id: string; role: string }, feature: ProOnlyFeature): Promise<void> {
    if (await this.limited(user)) throw proOnly(feature);
  }

  /**
   * The oldest history a free user sees: `floor` as a calendar day (YYYY-MM-DD) and `since` as an
   * instant. Null for Pro and while Pro isn't on sale. Counted in UTC days, so it may differ from the
   * user's own calendar by a few hours. Nothing is deleted: older rows come back with Pro.
   */
  async historyWindow(user: { id: string; role: string }): Promise<{ floor: string; since: Date } | null> {
    if (!(await this.limited(user))) return null;
    const d = new Date();
    d.setUTCHours(0, 0, 0, 0);
    d.setUTCDate(d.getUTCDate() - (FREE_LIMITS.historyDays - 1));
    return { floor: d.toISOString().slice(0, 10), since: d };
  }

  /** Admins always; everyone else needs an active grant or subscription, whether or not billing is enforced. */
  async has(user: { id: string; role: string }, feature: SellableFeature): Promise<boolean> {
    if (user.role === 'ADMIN') return true;
    if (feature === 'pro' && !this.proEnforced) return true;
    const row = await this.prisma.entitlement.findFirst({
      // Coach and Organisations plans include Pro (the organisation's payer, never its members).
      where: { userId: user.id, feature: feature === 'pro' ? { in: ['pro', 'coach', 'organisations'] } : feature, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
      select: { id: true },
    });
    return !!row;
  }
}

type Row = { feature: PaidFeature; source: EntitlementSource; expiresAt: Date | null };

/**
 * Pro from the user's active rows (sorted with no-expiry first, then latest expiry). A Pro row
 * wins over Pro included in a plan; Lifetime (store, no expiry) wins over everything.
 */
function proAccess(rows: Row[], proEnforced: boolean): FeatureAccess {
  const pro = rows.filter((r) => r.feature === 'pro');
  const own = pro[0];
  const lifetime = pro.some((r) => r.source === 'store' && r.expiresAt === null);
  const storeSubscription = pro.some((r) => r.source === 'store' && r.expiresAt !== null);
  const base = { feature: 'pro' as const, comingSoon: false, lifetime, storeSubscription };
  if (own) return { ...base, active: true, source: own.source, expiresAt: own.expiresAt?.toISOString() ?? null };
  const plan = rows.find((r) => r.feature === 'coach' || r.feature === 'organisations');
  if (plan) return { ...base, active: true, source: 'plan', expiresAt: plan.expiresAt?.toISOString() ?? null };
  if (!proEnforced) return { ...base, active: true, source: 'open', expiresAt: null };
  return { ...base, active: false, source: null, expiresAt: null };
}
