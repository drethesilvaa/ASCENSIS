import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './bootstrap.js';
import type { Env } from './config/env.js';

const app = await NestFactory.create(AppModule, { bufferLogs: false });
configureApp(app);
const port = app.get<ConfigService<Env, true>>(ConfigService).get('PORT', { infer: true });
await app.listen(port, '0.0.0.0');
new Logger('Bootstrap').log(`Ascensis API listening on http://localhost:${port}/api/v1`);
