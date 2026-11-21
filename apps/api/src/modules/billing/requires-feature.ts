import { type CanActivate, type ExecutionContext, HttpException, HttpStatus, Injectable, SetMetadata, UseGuards, applyDecorators } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { AuthUser } from '../../common/auth.js';
import { EntitlementsService, type SellableFeature } from './entitlements.service.js';

const FEATURE_KEY = 'ascensis:paid-feature';

export const FEATURE_LABEL: Record<SellableFeature, string> = { coach: 'Coaching athletes', organisations: 'Running an organisation' };

/** The 402 every paid route answers without access. The app routes it to the paywall. */
export const subscriptionRequired = (feature: SellableFeature, message = `${FEATURE_LABEL[feature]} needs a subscription.`) =>
  new HttpException({ code: 'subscription_required', feature, message }, HttpStatus.PAYMENT_REQUIRED);

/** Runs after the global JwtAuthGuard, so request.user is already set. */
@Injectable()
export class PaidFeatureGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly entitlements: EntitlementsService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const feature = this.reflector.getAllAndOverride<SellableFeature | undefined>(FEATURE_KEY, [context.getHandler(), context.getClass()]);
    if (!feature) return true;
    const user = context.switchToHttp().getRequest<Request & { user?: AuthUser }>().user;
    if (user && (await this.entitlements.has(user, feature))) return true;
    throw subscriptionRequired(feature);
  }
}

/** Marks a route as part of a paid feature. Open to everyone while BILLING_ENFORCED is off. */
export const RequiresFeature = (feature: SellableFeature) => applyDecorators(SetMetadata(FEATURE_KEY, feature), UseGuards(PaidFeatureGuard));
