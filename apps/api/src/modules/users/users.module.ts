import { Module } from '@nestjs/common';
import { ActivitiesRederiveService } from './rederive.service.js';
import { PhotosController } from './photos.controller.js';
import { UsersController } from './users.controller.js';

@Module({ controllers: [UsersController, PhotosController], providers: [ActivitiesRederiveService] })
export class UsersModule {}
