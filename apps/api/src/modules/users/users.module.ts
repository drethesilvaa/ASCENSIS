import { Module } from '@nestjs/common';
import { AccountDeletionController } from './account-deletion.controller.js';
import { ActivitiesRederiveService } from './rederive.service.js';
import { PhotosController } from './photos.controller.js';
import { PrivacyPolicyController } from './privacy-policy.controller.js';
import { TermsController } from './terms.controller.js';
import { SupportController } from './support.controller.js';
import { UsersController } from './users.controller.js';

@Module({ controllers: [UsersController, PhotosController, AccountDeletionController, PrivacyPolicyController, TermsController, SupportController], providers: [ActivitiesRederiveService] })
export class UsersModule {}
