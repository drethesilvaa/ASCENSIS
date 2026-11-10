import { Module } from '@nestjs/common';
import { ActivitiesModule } from '../activities/activities.module.js';
import { HealthController } from './health.controller.js';

@Module({ imports: [ActivitiesModule], controllers: [HealthController] })
export class IntegrationsModule {}
