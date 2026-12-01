import { Module } from '@nestjs/common';
import { ActivitiesModule } from '../activities/activities.module.js';
import { DetectedActivitiesController } from './detected-activities.controller.js';
import { DetectedActivitiesService } from './detected-activities.service.js';
import { HealthController } from './health.controller.js';
import { HealthImportService } from './health-import.service.js';
import { ExternalController } from './external.controller.js';

// DetectedActivitiesController first: its static "detected" routes must win over HealthController's ":provider".
@Module({
  imports: [ActivitiesModule],
  controllers: [DetectedActivitiesController, HealthController, ExternalController],
  providers: [HealthImportService, DetectedActivitiesService],
  exports: [DetectedActivitiesService],
})
export class IntegrationsModule {}
