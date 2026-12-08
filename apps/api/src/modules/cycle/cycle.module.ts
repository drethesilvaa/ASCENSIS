import { Module } from '@nestjs/common';
import { CycleController } from './cycle.controller.js';
import { CycleService } from './cycle.service.js';

@Module({ controllers: [CycleController], providers: [CycleService] })
export class CycleModule {}
