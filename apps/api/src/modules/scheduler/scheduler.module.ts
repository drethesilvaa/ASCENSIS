import { Module } from '@nestjs/common';
import { SchedulerController } from './scheduler.controller.js';
import { RemindersService } from '../reminders/reminders.service.js';
import { RetentionService } from './retention.service.js';
import { SchedulerService } from './scheduler.service.js';
import { SocialModule } from '../social/social.module.js';
import { OrgsModule } from '../orgs/orgs.module.js';
import { IntegrationsModule } from '../integrations/integrations.module.js';

@Module({ imports: [SocialModule, OrgsModule, IntegrationsModule], controllers: [SchedulerController], providers: [SchedulerService, RemindersService, RetentionService] })
export class SchedulerModule {}
