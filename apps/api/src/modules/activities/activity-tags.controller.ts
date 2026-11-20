import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { type AuthUser, CurrentUser } from '../../common/auth.js';
import { ActivityTagsService } from './activity-tags.service.js';

/** Sessions friends tagged you in: add them to your own log, or say no. */
@Controller('activity-tags')
export class ActivityTagsController {
  constructor(private readonly tags: ActivityTagsService) {}

  @Get()
  incoming(@CurrentUser() user: AuthUser) {
    return this.tags.incoming(user.id);
  }

  @HttpCode(200)
  @Post(':id/accept')
  accept(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.tags.accept(user.id, id);
  }

  @HttpCode(200)
  @Post(':id/decline')
  decline(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.tags.decline(user.id, id);
  }
}
