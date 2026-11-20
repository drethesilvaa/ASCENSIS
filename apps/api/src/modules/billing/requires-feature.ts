import { type CanActivate, type ExecutionContext, HttpException, HttpStatus, Injectable, SetMetadata, UseGuards, applyDecorators } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { AuthUser } from '../../common/auth.js';
import type { PaidFeature } from '../../generated/prisma/client.js';
import { EntitlementsService } from './entitlements.service.js';

const FEATURE_KEY = 'ascensis:paid-feature';

const LABEL: Record<PaidFeature, string> = { challenges: 'Creating challenges', coach: 'Coaching athletes' };

/** Runs after the global JwtAuthGuard, so request.user is already set. */
@Injectable()
export class PaidFeatureGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly entitlements: EntitlementsService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const feature = this.reflector.getAllAndOverride<PaidFeature | undefined>(FEATURE_KEY, [context.getHandler(), context.getClass()]);
    if (!feature) return true;
    const user = context.switchToHttp().getRequest<Request & { user?: AuthUser }>().user;
    if (user && (await this.entitlements.has(user, feature))) return true;
    throw new HttpException(
      { code: 'subscription_required', feature, message: `${LABEL[feature]} needs a subscription.` },
      HttpStatus.PAYMENT_REQUIRED,
    );
  }
}

/** Marks a route as part of a paid feature. Open to everyone while BILLING_ENFORCED is off. */
export const RequiresFeature = (feature: PaidFeature) => applyDecorators(SetMetadata(FEATURE_KEY, feature), UseGuards(PaidFeatureGuard));
