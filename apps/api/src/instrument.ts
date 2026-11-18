/**
 * Sentry for the API. Loaded before anything else: `main.ts` imports it first, and
 * `start:prod` preloads it with `node --import` so tracing can instrument http and
 * express in this ESM app. Off unless SENTRY_DSN is set (and always off in tests).
 *
 * Privacy: the API handles health data and tokens, so nothing personal or
 * request-shaped is collected. Errors carry the stack trace, the route and the
 * internal account id only.
 */
import * as Sentry from '@sentry/nestjs';

// This runs before Nest's ConfigModule reads .env, so read it here for local development.
// On Render the variables are real environment variables and no file exists.
if (!process.env.SENTRY_DSN && process.env.NODE_ENV !== 'production') {
  try {
    process.loadEnvFile('.env');
  } catch {
    // No .env file: Sentry stays off.
  }
}

const dsn = process.env.SENTRY_DSN;
const nodeEnv = process.env.NODE_ENV ?? 'development';

if (dsn && nodeEnv !== 'test') {
  Sentry.init({
    dsn,
    environment: nodeEnv,
    // Every trace locally; a sample in production.
    tracesSampleRate: nodeEnv === 'production' ? 0.1 : 1.0,
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      // Prisma query parameters and local variables can hold health values.
      databaseQueryData: false,
      stackFrameVariables: false,
      genAI: { inputs: false, outputs: false },
    },
    initialScope: { tags: { edition: process.env.EDITION ?? 'fantasy' } },
  });
}
