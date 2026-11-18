import { Module } from '@nestjs/common';
import { CatalogController } from './catalog.controller.js';
import { CustomExercisesController } from './custom-exercises.controller.js';

@Module({ controllers: [CatalogController, CustomExercisesController] })
export class CatalogModule {}
