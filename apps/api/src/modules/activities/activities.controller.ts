import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { type AuthUser, CurrentUser } from '../../common/auth.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import {
  type CreateActivityDto,
  createActivitySchema,
  type ListActivitiesDto,
  listActivitiesSchema,
  type UpdateActivityDto,
  updateActivitySchema,
} from './activities.schemas.js';
import { ActivitiesService } from './activities.service.js';

const dailyQuery = z.object({ days: z.coerce.number().int().min(1).max(60).default(7) });

@Controller('activities')
export class ActivitiesController {
  constructor(private readonly activities: ActivitiesService) {}

  @Post()
  create(@CurrentUser() user: AuthUser, @Body(new ZodPipe(createActivitySchema)) body: CreateActivityDto) {
    return this.activities.create(user.id, body);
  }

  @Get()
  list(@CurrentUser() user: AuthUser, @Query(new ZodPipe(listActivitiesSchema)) query: ListActivitiesDto) {
    return this.activities.list(user.id, query);
  }

  @Get('daily')
  daily(@CurrentUser() user: AuthUser, @Query(new ZodPipe(dailyQuery)) query: z.infer<typeof dailyQuery>) {
    return this.activities.daily(user.id, query.days);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.activities.get(user.id, id);
  }

  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(updateActivitySchema)) body: UpdateActivityDto) {
    return this.activities.update(user.id, id, body);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.activities.remove(user.id, id);
  }
}
