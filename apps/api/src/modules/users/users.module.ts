import { Module } from '@nestjs/common';
import { ActivitiesRederiveService } from './rederive.service.js';
import { UsersController } from './users.controller.js';

@Module({ controllers: [UsersController], providers: [ActivitiesRederiveService] })
export class UsersModule {}
