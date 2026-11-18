// Must stay first: Sentry has to load before the modules it instruments.
import './instrument.js';
import 'reflect-metadata';
import { setEdition } from '@ascensis/engine';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './bootstrap.js';
import type { Env } from './config/env.js';

// Settle the edition before anything renders a name: it decides the words, never the rules.
const edition = setEdition(process.env.EDITION ?? 'fantasy');
const app = await NestFactory.create(AppModule, { bufferLogs: false });
configureApp(app);
const port = app.get<ConfigService<Env, true>>(ConfigService).get('PORT', { infer: true });
await app.listen(port, '0.0.0.0');
new Logger('Bootstrap').log(`Ascensis API (${edition} edition) listening on http://localhost:${port}/api/v1`);
