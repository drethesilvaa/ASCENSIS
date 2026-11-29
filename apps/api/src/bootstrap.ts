import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ConfigService } from '@nestjs/config';
import helmet from 'helmet';
import { AllExceptionsFilter } from './common/exception.filter.js';
import { requestContext } from './common/request-context.js';
import type { Env } from './config/env.js';

/** Global HTTP configuration, shared by the server and the integration tests. */
export function configureApp(app: INestApplication): void {
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  const origins = config.get('CORS_ORIGINS', { infer: true });
  // Without this every request looks like it comes from the proxy, so all users share one rate-limit bucket.
  // A hop count (not `true`) so a client cannot pick its own IP with a forged X-Forwarded-For.
  (app as unknown as NestExpressApplication).set('trust proxy', config.get('TRUST_PROXY_HOPS', { infer: true }));
  app.use(requestContext);
  app.use(helmet());
  // Profile photos arrive as base64 JSON (~100 KB); everything else is far smaller.
  (app as unknown as NestExpressApplication).useBodyParser('json', { limit: '1mb' });
  app.enableCors({ origin: origins === '*' ? true : origins.split(',').map((o) => o.trim()) });
  app.setGlobalPrefix('api/v1');
  app.useGlobalFilters(new AllExceptionsFilter());
  app.enableShutdownHooks();
}
