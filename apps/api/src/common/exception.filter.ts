import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { SentryExceptionCaptured } from '@sentry/nestjs';
import type { Request, Response } from 'express';
import { requestLang, trFor } from './i18n.js';
import { reportServerError } from './monitoring.js';

interface ErrorBody {
  statusCode: number;
  error: string;
  message: string;
  issues?: unknown;
  [key: string]: unknown;
}

/**
 * One error shape for the whole API:
 *   { statusCode, error, message, issues?, ...extra }
 * Unexpected errors are logged with their stack and returned as a generic
 * 500: never swallowed, never leaked.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exception');

  // Reports unexpected (non-HTTP) errors to Sentry; 5xx HttpExceptions are reported below.
  @SentryExceptionCaptured()
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let body: ErrorBody;
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const payload = exception.getResponse();
      const extra = typeof payload === 'object' && payload !== null ? (payload as Record<string, unknown>) : {};
      const message = typeof payload === 'string' ? payload : Array.isArray(extra.message) ? extra.message.join('; ') : String(extra.message ?? exception.message);
      body = { ...extra, statusCode: status, error: HttpStatus[status] ?? 'ERROR', message };
      if (status >= 500) {
        this.logger.error(`${request.method} ${request.url} → ${status} ${message}`, exception.stack);
        reportServerError(exception, { method: request.method, path: request.path, userId: (request as Request & { user?: { id?: string } }).user?.id });
      }
    } else {
      const err = exception as { code?: string; message?: string; stack?: string };
      // Prisma: unique constraint → 409, missing record → 404.
      if (err?.code === 'P2002') {
        body = { statusCode: 409, error: 'CONFLICT', message: 'That already exists.' };
      } else if (err?.code === 'P2025') {
        body = { statusCode: 404, error: 'NOT_FOUND', message: 'Not found.' };
      } else {
        this.logger.error(`${request.method} ${request.url} → unhandled: ${err?.message ?? exception}`, err?.stack);
        body = { statusCode: 500, error: 'INTERNAL_SERVER_ERROR', message: 'Something went wrong on our side. Nothing was lost. Try again.' };
      }
    }
    // Messages are written in English; the athlete reads them in the app's language.
    const lang = requestLang(request);
    if (lang !== 'en') {
      body.message = trFor(lang, body.message);
      if (Array.isArray(body.issues)) body.issues = body.issues.map((i: unknown) => (i && typeof i === 'object' && typeof (i as { message?: unknown }).message === 'string' ? { ...i, message: trFor(lang, (i as { message: string }).message) } : i));
    }
    response.status(body.statusCode).json(body);
  }
}
