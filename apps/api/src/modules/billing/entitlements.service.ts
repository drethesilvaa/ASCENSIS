import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env.js';
import { PrismaService } from '../../common/prisma.service.js';
import type { EntitlementSource, PaidFeature } from '../../generated/prisma/client.js';

/** What professionals subscribe to monthly. The paid download includes everything else. */
export type SellableFeature = Exclude<PaidFeature, 'challenges'>;
export const PAID_FEATURES: readonly SellableFeature[] = ['coach', 'organisations'];

export interface FeatureAccess {
  feature: SellableFeature;
  active: boolean;
  /** 'staff' for admins; 'comp' for free grants (creators, partners); 'store' for subscribers. */
  source: EntitlementSource | 'staff' | null;
  expiresAt: string | null;
  /** No access, and the plan can't be bought yet (billing not enforced): the app says "coming soon". */
  comingSoon: boolean;
}

export interface EntitlementSummary {
  enforced: boolean;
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

  async summary(user: { id: string; role: string }): Promise<EntitlementSummary> {
    const enforced = this.enforced;
    const staff = user.role === 'ADMIN';
    const rows = staff ? [] : await this.prisma.entitlement.findMany({
      where: { userId: user.id, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
      orderBy: { expiresAt: { sort: 'desc', nulls: 'first' } },
    });
    const features = Object.fromEntries(PAID_FEATURES.map((feature) => {
      if (staff) return [feature, { feature, active: true, source: 'staff', expiresAt: null, comingSoon: false }];
      const row = rows.find((r) => r.feature === feature);
      return [feature, { feature, active: !!row, source: row?.source ?? null, expiresAt: row?.expiresAt?.toISOString() ?? null, comingSoon: !row && !enforced }];
    })) as Record<SellableFeature, FeatureAccess>;
    return { enforced, features };
  }

  /** Admins always; everyone else needs an active grant or subscription, whether or not billing is enforced. */
  async has(user: { id: string; role: string }, feature: SellableFeature): Promise<boolean> {
    if (user.role === 'ADMIN') return true;
    const row = await this.prisma.entitlement.findFirst({
      where: { userId: user.id, feature, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
      select: { id: true },
    });
    return !!row;
  }
}
