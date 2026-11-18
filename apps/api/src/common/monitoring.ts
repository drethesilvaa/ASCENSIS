import * as Sentry from '@sentry/nestjs';

/** Sentry is initialised in `src/instrument.ts`; this only reports into it. */
export const sentryEnabled = (): boolean => Sentry.isInitialized();

/**
 * Report a 5xx HttpException. Unexpected (non-HTTP) errors are captured by
 * `@SentryExceptionCaptured()` on the global filter; Sentry skips HttpExceptions
 * there because most are expected (404, 400), so server failures are sent here.
 */
export function reportServerError(error: unknown, route: { method: string; path: string; userId?: string }): void {
  if (!Sentry.isInitialized()) return;
  Sentry.withScope((scope) => {
    scope.setTag('route', `${route.method} ${route.path}`);
    if (route.userId) scope.setUser({ id: route.userId });
    Sentry.captureException(error);
  });
}
