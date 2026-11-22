import { Module } from '@nestjs/common';
import { AppLinks } from '../../common/app-links.js';
import { ProfileController } from './profile.controller.js';

@Module({ controllers: [ProfileController], providers: [AppLinks] })
export class ProfileModule {}
