import { CoachModule } from '../coach/coach.module.js';
import { PhotoMigrationService } from './photo-migration.js';
import { Module } from '@nestjs/common';
import { ActivitiesController } from './activities.controller.js';
import { ActivitiesService } from './activities.service.js';
import { ActivityReactionsController } from './activity-reactions.controller.js';
import { ActivityTagsController } from './activity-tags.controller.js';
import { ActivityTagsService } from './activity-tags.service.js';
import { TemplatesController } from './templates.controller.js';

// TemplatesController first: its static routes ("templates") must win over ActivitiesController's ":id".
@Module({ imports: [CoachModule], controllers: [TemplatesController, ActivityTagsController, ActivityReactionsController, ActivitiesController], providers: [ActivitiesService, ActivityTagsService, PhotoMigrationService], exports: [ActivitiesService] })
export class ActivitiesModule {}
