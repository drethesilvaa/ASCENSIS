import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { z } from 'zod';
import { type AuthUser, CurrentUser } from '../../common/auth.js';
import { Feature } from '../../common/features.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import { DetectedActivitiesService } from './detected-activities.service.js';

const confirmSchema = z.object({
  typeKey: z.string().min(1).max(40).optional(),
  title: z.string().max(80).nullish(),
  notes: z.string().trim().max(2000).nullish(),
});

/** Workouts the health sync found and is holding for the athlete to review (see DetectedActivitiesService). */
@Feature('health_sync')
@Controller('integrations/health/detected')
export class DetectedActivitiesController {
  constructor(private readonly detected: DetectedActivitiesService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.detected.list(user.id);
  }

  @HttpCode(200)
  @Post('confirm-all')
  confirmAll(@CurrentUser() user: AuthUser) {
    return this.detected.confirmAll(user.id);
  }

  @HttpCode(200)
  @Post(':id/confirm')
  confirm(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(confirmSchema)) body: z.infer<typeof confirmSchema>) {
    return this.detected.confirm(user.id, id, { typeKey: body.typeKey, title: body.title, notes: body.notes });
  }

  @HttpCode(200)
  @Post(':id/discard')
  discard(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.detected.discard(user.id, id);
  }
}
