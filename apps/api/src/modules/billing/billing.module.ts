import { Global, Module } from '@nestjs/common';
import { BillingController } from './billing.controller.js';
import { EntitlementsService } from './entitlements.service.js';
import { PaidFeatureGuard } from './requires-feature.js';

/** Global so any module can mark routes with @RequiresFeature(). */
@Global()
@Module({ controllers: [BillingController], providers: [EntitlementsService, PaidFeatureGuard], exports: [EntitlementsService, PaidFeatureGuard] })
export class BillingModule {}
