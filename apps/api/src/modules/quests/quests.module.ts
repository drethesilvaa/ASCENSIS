import { Module } from '@nestjs/common';
import { QuestsController } from './quests.controller.js';

@Module({ controllers: [QuestsController] })
export class QuestsModule {}
