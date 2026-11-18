import { Module } from '@nestjs/common';
import { ActivitiesController } from './activities.controller.js';
import { ActivitiesService } from './activities.service.js';
import { TemplatesController } from './templates.controller.js';

// TemplatesController first: its static routes ("templates") must win over ActivitiesController's ":id".
@Module({ controllers: [TemplatesController, ActivitiesController], providers: [ActivitiesService], exports: [ActivitiesService] })
export class ActivitiesModule {}
