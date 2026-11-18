import { Module } from '@nestjs/common';
import { ActivitiesModule } from '../activities/activities.module.js';
import { EditionsController } from './editions.controller.js';

@Module({ imports: [ActivitiesModule], controllers: [EditionsController] })
export class EditionsModule {}
