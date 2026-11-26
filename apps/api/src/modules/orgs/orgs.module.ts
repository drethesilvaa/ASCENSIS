import { Module } from '@nestjs/common';
import { AppLinks } from '../../common/app-links.js';
import { ClubsController } from './clubs.controller.js';
import { ClubNudgesService } from './club-nudges.service.js';
import { OrgsController } from './orgs.controller.js';

@Module({ controllers: [OrgsController, ClubsController], providers: [ClubNudgesService, AppLinks], exports: [ClubNudgesService] })
export class OrgsModule {}
