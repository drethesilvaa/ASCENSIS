import { Module } from '@nestjs/common';
import { CatalogController } from './catalog.controller.js';
import { CustomExercisesController } from './custom-exercises.controller.js';
import { ReadyController } from './ready.controller.js';

@Module({ controllers: [CatalogController, ReadyController, CustomExercisesController] })
export class CatalogModule {}
