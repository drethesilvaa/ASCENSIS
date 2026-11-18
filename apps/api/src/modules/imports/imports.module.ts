import { Module } from '@nestjs/common';
import { ActivitiesModule } from '../activities/activities.module.js';
import { ImportsController } from './imports.controller.js';

@Module({ imports: [ActivitiesModule], controllers: [ImportsController] })
export class ImportsModule {}
