import { Module } from '@nestjs/common';
import { SchedulerController } from './scheduler.controller.js';
import { RemindersService } from '../reminders/reminders.service.js';
import { SchedulerService } from './scheduler.service.js';

@Module({ controllers: [SchedulerController], providers: [SchedulerService, RemindersService] })
export class SchedulerModule {}
