import { Module } from '@nestjs/common';
import { ActivitiesModule } from '../activities/activities.module.js';
import { HealthController } from './health.controller.js';
import { ExternalController } from './external.controller.js';

@Module({ imports: [ActivitiesModule], controllers: [HealthController, ExternalController] })
export class IntegrationsModule {}
