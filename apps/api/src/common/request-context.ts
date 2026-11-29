import { Logger } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

/** Requests slower than this are logged even when they succeed. */
export const SLOW_REQUEST_MS = 2_000;

const INCOMING_ID = /^[A-Za-z0-9_-]{8,64}$/;
const logger = new Logger('Http');

/** The id of the request being handled, set by `requestContext`. */
export const requestIdOf = (request: Request): string | undefined => (request as Request & { requestId?: string }).requestId;

/**
 * Gives every request an id (kept from a well-formed incoming `x-request-id`, so
 * the proxy's id carries through), returns it as `x-request-id`, tags Sentry with
 * it, and writes one structured line for every failed (5xx) or slow request.
 *
 * Only the path is logged, never the query string: email-link pages carry
 * one-time tokens there. No bodies, headers or IPs are logged.
 */
export function requestContext(request: Request, response: Response, next: NextFunction): void {
  const incoming = request.header('x-request-id');
  const id = incoming && INCOMING_ID.test(incoming) ? incoming : randomUUID();
  (request as Request & { requestId?: string }).requestId = id;
  response.setHeader('x-request-id', id);
  if (Sentry.isInitialized()) Sentry.getIsolationScope().setTag('request_id', id);

  const started = process.hrtime.bigint();
  response.on('finish', () => {
    const ms = Number(process.hrtime.bigint() - started) / 1e6;
    const status = response.statusCode;
    if (status < 500 && ms < SLOW_REQUEST_MS) return;
    // A kill switch answering 503 is intended, not a failure.
    if (response.getHeader('x-feature-disabled') && ms < SLOW_REQUEST_MS) return;
    const line = JSON.stringify({
      requestId: id,
      method: request.method,
      // The matched route ("/api/v1/activities/:id") groups alike requests; fall back to the bare path.
      route: (request.route as { path?: string } | undefined)?.path ?? request.path,
      status,
      ms: Math.round(ms),
      userId: (request as Request & { user?: { id?: string } }).user?.id,
      appVersion: request.header('x-app-version')?.slice(0, 32),
    });
    if (status >= 500) logger.error(line);
    else logger.warn(`slow ${line}`);
  });
  next();
}
