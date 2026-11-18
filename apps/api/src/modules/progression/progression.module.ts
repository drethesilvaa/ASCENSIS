import { Global, Module } from '@nestjs/common';
import { Clock } from '../../common/dates.js';
import { BodyweightController } from './bodyweight.controller.js';
import { PauseController } from './pause.controller.js';
import { PreferencesController } from './preferences.controller.js';
import { ProgressionController } from './progression.controller.js';
import { ProgressionService } from './progression.service.js';
import { WellbeingController } from './wellbeing.controller.js';

@Global()
@Module({ controllers: [ProgressionController, PreferencesController, WellbeingController, BodyweightController, PauseController], providers: [ProgressionService, Clock], exports: [ProgressionService, Clock] })
export class ProgressionModule {}
