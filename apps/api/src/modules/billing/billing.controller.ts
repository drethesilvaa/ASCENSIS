import { Body, Controller, Delete, Get, Headers, HttpCode, Param, ParseUUIDPipe, Post, Query, UnauthorizedException } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { type AuthUser, CurrentUser, Public, Roles } from '../../common/auth.js';
import { PrismaService } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import { EntitlementsService } from './entitlements.service.js';
import { RevenueCatService } from './revenuecat.service.js';

const feature = z.enum(['coach', 'organisations', 'pro']);
const compSchema = z.object({
  userId: z.uuid(),
  features: z.array(feature).min(1),
  /** Omit for no end date. */
  expiresAt: z.iso.datetime({ offset: true }).optional(),
  note: z.string().trim().max(200).optional(),
});
const revenueCatEventSchema = z.object({
  id: z.string().max(200).optional(),
  type: z.string().max(80).optional(),
  app_user_id: z.string().max(200).optional(),
  original_app_user_id: z.string().max(200).optional(),
  aliases: z.array(z.string().max(200)).max(100).optional(),
  transferred_from: z.array(z.string().max(200)).max(100).optional(),
  transferred_to: z.array(z.string().max(200)).max(100).optional(),
  period_type: z.string().max(40).optional(),
});
const revenueCatWebhookSchema = z.object({ event: revenueCatEventSchema.optional() });

@Controller()
export class BillingController {
  constructor(
    private readonly entitlements: EntitlementsService,
    private readonly prisma: PrismaService,
    private readonly revenuecat: RevenueCatService,
  ) {}

  /** Which paid features this user can use. The app shows a paywall for inactive ones. */
  @Get('me/entitlements')
  mine(@CurrentUser() user: AuthUser) {
    return this.entitlements.summary(user);
  }

  /**
   * The app calls this right after a purchase or a restore, so access starts at once
   * instead of when RevenueCat's webhook arrives.
   */
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('me/entitlements/refresh')
  @HttpCode(200)
  async refresh(@CurrentUser() user: AuthUser) {
    if (this.revenuecat.configured) await this.revenuecat.sync(user.id);
    return this.entitlements.summary(user);
  }

  /** RevenueCat calls this on every subscription event (purchase, renewal, cancellation, refund…). */
  @Public()
  @Post('billing/revenuecat/webhook')
  @HttpCode(200)
  async webhook(@Headers('authorization') authorization: string | undefined, @Body(new ZodPipe(revenueCatWebhookSchema)) body: z.infer<typeof revenueCatWebhookSchema>) {
    if (!this.revenuecat.authorised(authorization)) throw new UnauthorizedException();
    if (body?.event && body.event.type !== 'TEST') await this.revenuecat.handle(body.event);
    return { ok: true };
  }

  /**
   * Staff: who has Coach or Organisations access, from the store or comped.
   * Active rows first; `all` also lists expired ones.
   */
  @Roles('ADMIN')
  @Get('admin/subscriptions')
  async subscriptions(@Query(new ZodPipe(z.object({ status: z.enum(['active', 'all']).default('active') }))) query: { status: 'active' | 'all' }) {
    const now = new Date();
    const rows = await this.prisma.entitlement.findMany({
      where: { feature: { in: ['coach', 'organisations', 'pro'] }, ...(query.status === 'active' ? { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] } : {}) },
      select: { id: true, feature: true, source: true, reference: true, expiresAt: true, createdAt: true, updatedAt: true, user: { select: { id: true, email: true, profile: { select: { displayName: true } } } } },
      orderBy: { updatedAt: 'desc' },
      take: 1000,
    });
    const subscriptions = rows.map((r) => ({ ...r, active: !r.expiresAt || r.expiresAt > now }));
    const active = subscriptions.filter((r) => r.active);
    const count = (feature: string, source?: string) => new Set(active.filter((r) => r.feature === feature && (!source || r.source === source)).map((r) => r.user.id)).size;
    return {
      enforced: this.entitlements.enforced,
      totals: {
        coach: { total: count('coach'), store: count('coach', 'store'), comp: count('coach', 'comp') },
        organisations: { total: count('organisations'), store: count('organisations', 'store'), comp: count('organisations', 'comp') },
        pro: { total: count('pro'), store: count('pro', 'store'), comp: count('pro', 'comp') },
      },
      subscriptions,
    };
  }

  /** Staff: give a user free access (testers, partners, coaches you onboard by hand). */
  @Roles('ADMIN')
  @Post('admin/entitlements/comp')
  async comp(@CurrentUser() admin: AuthUser, @Body(new ZodPipe(compSchema)) body: z.infer<typeof compSchema>) {
    const expiresAt = body.expiresAt ? new Date(body.expiresAt) : null;
    await this.prisma.$transaction(body.features.map((f) => this.prisma.entitlement.upsert({
      where: { userId_feature_source: { userId: body.userId, feature: f, source: 'comp' } },
      create: { userId: body.userId, feature: f, source: 'comp', expiresAt, reference: body.note, grantedBy: admin.id },
      update: { expiresAt, reference: body.note, grantedBy: admin.id },
    })));
    return this.entitlements.summary({ id: body.userId, role: 'USER' });
  }

  /** Staff: take free access away again. */
  @Roles('ADMIN')
  @Delete('admin/entitlements/comp/:userId/:feature')
  async revokeComp(@Param('userId', ParseUUIDPipe) userId: string, @Param('feature', new ZodPipe(feature)) f: z.infer<typeof feature>) {
    await this.prisma.entitlement.deleteMany({ where: { userId, feature: f, source: 'comp' } });
    return this.entitlements.summary({ id: userId, role: 'USER' });
  }
}
