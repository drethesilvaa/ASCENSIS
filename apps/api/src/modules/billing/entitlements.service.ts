import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env.js';
import { PrismaService } from '../../common/prisma.service.js';
import type { EntitlementSource, PaidFeature } from '../../generated/prisma/client.js';

export const PAID_FEATURES: readonly PaidFeature[] = ['challenges', 'coach'];

export interface FeatureAccess {
  feature: PaidFeature;
  active: boolean;
  /** 'beta' while billing is not enforced; 'staff' for admins. */
  source: EntitlementSource | 'beta' | 'staff' | null;
  expiresAt: string | null;
}

export interface EntitlementSummary {
  enforced: boolean;
  features: Record<PaidFeature, FeatureAccess>;
}

@Injectable()
export class EntitlementsService {
  constructor(private readonly prisma: PrismaService, private readonly config: ConfigService<Env, true>) {}

  get enforced(): boolean {
    return this.config.get('BILLING_ENFORCED', { infer: true });
  }

  async summary(user: { id: string; role: string }): Promise<EntitlementSummary> {
    const enforced = this.enforced;
    const free = !enforced ? 'beta' : user.role === 'ADMIN' ? 'staff' : null;
    const rows = free ? [] : await this.prisma.entitlement.findMany({
      where: { userId: user.id, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
      orderBy: { expiresAt: { sort: 'desc', nulls: 'first' } },
    });
    const features = Object.fromEntries(PAID_FEATURES.map((feature) => {
      if (free) return [feature, { feature, active: true, source: free, expiresAt: null }];
      const row = rows.find((r) => r.feature === feature);
      return [feature, { feature, active: !!row, source: row?.source ?? null, expiresAt: row?.expiresAt?.toISOString() ?? null }];
    })) as Record<PaidFeature, FeatureAccess>;
    return { enforced, features };
  }

  async has(user: { id: string; role: string }, feature: PaidFeature): Promise<boolean> {
    if (!this.enforced || user.role === 'ADMIN') return true;
    const row = await this.prisma.entitlement.findFirst({
      where: { userId: user.id, feature, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
      select: { id: true },
    });
    return !!row;
  }
}
