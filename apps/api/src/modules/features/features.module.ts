import { Global, Module } from '@nestjs/common';
import { FeatureSwitches } from '../../common/features.js';
import { FeaturesController } from './features.controller.js';

@Global()
@Module({ controllers: [FeaturesController], providers: [FeatureSwitches], exports: [FeatureSwitches] })
export class FeaturesModule {}
