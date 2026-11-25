import { Module } from '@nestjs/common';
import { BjjController } from './bjj.controller.js';

@Module({ controllers: [BjjController] })
export class BjjModule {}
