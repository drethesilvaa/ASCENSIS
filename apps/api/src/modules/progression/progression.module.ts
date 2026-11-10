import { Global, Module } from '@nestjs/common';
import { Clock } from '../../common/dates.js';
import { ProgressionController } from './progression.controller.js';
import { ProgressionService } from './progression.service.js';

@Global()
@Module({ controllers: [ProgressionController], providers: [ProgressionService, Clock], exports: [ProgressionService, Clock] })
export class ProgressionModule {}
