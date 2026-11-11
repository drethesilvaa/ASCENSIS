import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ConfigService } from '@nestjs/config';
import helmet from 'helmet';
import { AllExceptionsFilter } from './common/exception.filter.js';
import type { Env } from './config/env.js';

/** Global HTTP configuration, shared by the server and the integration tests. */
export function configureApp(app: INestApplication): void {
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  const origins = config.get('CORS_ORIGINS', { infer: true });
  app.use(helmet());
  // Profile photos arrive as base64 JSON (~100 KB); everything else is far smaller.
  (app as unknown as NestExpressApplication).useBodyParser('json', { limit: '1mb' });
  app.enableCors({ origin: origins === '*' ? true : origins.split(',').map((o) => o.trim()) });
  app.setGlobalPrefix('api/v1');
  app.useGlobalFilters(new AllExceptionsFilter());
  app.enableShutdownHooks();
}
