import { Controller, Post } from '@nestjs/common';
import { Roles } from '../../common/auth.js';
import { Role } from '../../generated/prisma/client.js';
import { SchedulerService } from './scheduler.service.js';

@Controller('admin/scheduler')
export class SchedulerController {
  constructor(private readonly scheduler: SchedulerService) {}

  /** Manual trigger used by staff and by deployment smoke tests. */
  @Roles(Role.ADMIN)
  @Post('run')
  run() { return this.scheduler.runOnce('manual'); }
}
