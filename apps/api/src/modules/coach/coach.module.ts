import { Module } from '@nestjs/common';
import { CoachController } from './coach.controller.js';
import { CoachWorkoutsController } from './coach-workouts.controller.js';
import { CoachWorkoutsService } from './coach-workouts.service.js';

@Module({ controllers: [CoachController, CoachWorkoutsController], providers: [CoachWorkoutsService], exports: [CoachWorkoutsService] })
export class CoachModule {}
