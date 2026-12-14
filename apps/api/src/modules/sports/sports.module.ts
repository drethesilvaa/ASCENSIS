import { Module } from '@nestjs/common';
import { DisciplinesController } from './disciplines.controller.js';
import { SportsController } from './sports.controller.js';

@Module({ controllers: [SportsController, DisciplinesController] })
export class SportsModule {}
