import { Module } from '@nestjs/common';
import { AccountDeletionController } from './account-deletion.controller.js';
import { ActivitiesRederiveService } from './rederive.service.js';
import { PhotosController } from './photos.controller.js';
import { UsersController } from './users.controller.js';

@Module({ controllers: [UsersController, PhotosController, AccountDeletionController], providers: [ActivitiesRederiveService] })
export class UsersModule {}
