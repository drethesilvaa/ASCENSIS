import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { timingSafeEqual } from 'node:crypto';
import type { Env } from '../../config/env.js';
import { PrismaService } from '../../common/prisma.service.js';
import { markReferral } from '../referrals/codes.js';
import { PAID_FEATURES } from './entitlements.service.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The parts of a RevenueCat webhook event this API reads. */
export interface RevenueCatEvent {
  id?: string;
  type?: string;
  app_user_id?: string;
  original_app_user_id?: string;
  aliases?: string[];
  transferred_from?: string[];
  transferred_to?: string[];
  period_type?: string;
}

interface SubscriberEntitlement {
  expires_date: string | null;
  grace_period_expires_date?: string | null;
  product_identifier?: string;
}

/**
 * Keeps the store-bought Entitlement rows in step with RevenueCat.
 *
 * RevenueCat is the source of truth: on every webhook (and when the app asks after a purchase)
 * the API reads the subscriber from RevenueCat and copies the `coach` and `organisations`
 * entitlements across. Reading the whole state, instead of applying each event, handles
 * renewals, cancellations, refunds, billing retries and transfers the same way and is safe to repeat.
 * The RevenueCat App User ID is the API user id (the app calls Purchases.logIn(user.id)).
 */
@Injectable()
export class RevenueCatService {
  private readonly log = new Logger(RevenueCatService.name);

  constructor(private readonly prisma: PrismaService, private readonly config: ConfigService<Env, true>) {}

  get configured(): boolean {
    return !!this.config.get('REVENUECAT_SECRET_KEY', { infer: true });
  }

  /** The webhook's Authorization header must equal the configured secret exactly. */
  authorised(header: string | undefined): boolean {
    const secret = this.config.get('REVENUECAT_WEBHOOK_SECRET', { infer: true });
    if (!secret || !header) return false;
    const a = Buffer.from(header);
    const b = Buffer.from(secret);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  async handle(event: RevenueCatEvent): Promise<void> {
    const ids = new Set(
      [event.app_user_id, event.original_app_user_id, ...(event.aliases ?? []), ...(event.transferred_from ?? []), ...(event.transferred_to ?? [])]
        .filter((id): id is string => typeof id === 'string' && UUID.test(id)),
    );
    for (const id of ids) await this.sync(id);

    // A creator's follower counts as paying once real money moves: not at the start of a free trial.
    if ((event.type === 'INITIAL_PURCHASE' || event.type === 'RENEWAL') && event.period_type === 'NORMAL' && event.app_user_id && UUID.test(event.app_user_id)) {
      // Kept on the account too, for a creator code added after the purchase.
      await this.prisma.user.updateMany({ where: { id: event.app_user_id, firstPaidAt: null }, data: { firstPaidAt: new Date() } });
      await markReferral(this.prisma, event.app_user_id, 'firstPaidAt');
    }
  }

  /** Copies this user's RevenueCat entitlements into Entitlement rows (source 'store'). */
  async sync(userId: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
    if (!user) return; // Deleted accounts: the subscription may still renew in the store; nothing to grant.

    const entitlements = await this.fetchEntitlements(userId);
    const now = new Date();
    for (const feature of PAID_FEATURES) {
      const e = entitlements[feature];
      if (e) {
        const expiresAt = latest(e.expires_date, e.grace_period_expires_date);
        await this.prisma.entitlement.upsert({
          where: { userId_feature_source: { userId, feature, source: 'store' } },
          create: { userId, feature, source: 'store', expiresAt, reference: e.product_identifier ?? null },
          update: { expiresAt, reference: e.product_identifier ?? null },
        });
      } else {
        // Gone from RevenueCat (refunded or revoked): end access now rather than at the old expiry.
        await this.prisma.entitlement.updateMany({
          where: { userId, feature, source: 'store', OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
          data: { expiresAt: now },
        });
      }
    }
  }

  private async fetchEntitlements(userId: string): Promise<Partial<Record<string, SubscriberEntitlement>>> {
    const key = this.config.get('REVENUECAT_SECRET_KEY', { infer: true });
    if (!key) throw new ServiceUnavailableException('Subscriptions are not set up on this server.');
    const base = this.config.get('REVENUECAT_API_URL', { infer: true });
    const res = await fetch(`${base}/subscribers/${encodeURIComponent(userId)}`, {
      headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      this.log.error(`RevenueCat subscriber lookup failed: ${res.status}`);
      // A 5xx makes RevenueCat retry the webhook later.
      throw new ServiceUnavailableException('Could not reach the subscription service.');
    }
    const body = (await res.json()) as { subscriber?: { entitlements?: Record<string, SubscriberEntitlement> } };
    return body.subscriber?.entitlements ?? {};
  }
}

/** The later of two dates; null when either is null (null = never expires). */
function latest(a: string | null | undefined, b: string | null | undefined): Date | null {
  if (a === null) return null;
  const dates = [a, b].filter((d): d is string => !!d).map((d) => new Date(d));
  if (dates.length === 0) return null;
  return new Date(Math.max(...dates.map((d) => d.getTime())));
}
