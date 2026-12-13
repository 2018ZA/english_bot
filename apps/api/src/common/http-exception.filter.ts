import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import * as Sentry from '@sentry/node';
import type { Response } from 'express';
import type { ErrorBody, ErrorCode } from '@english-bot/api-contract';
import type { Logger } from '../infra/logger';
import type { AuthedRequest } from './auth';
import { AppError } from './app-error';

const STATUS_CODES: Record<number, ErrorCode> = {
  400: 'VALIDATION_ERROR',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  413: 'FILE_TOO_LARGE',
  429: 'RATE_LIMITED',
  503: 'SERVICE_UNAVAILABLE',
};

/**
 * Глобальный фильтр: любое исключение → `{error: {code, message, details?}}` (BE-01).
 * Стек вызовов наружу не отдаётся; 5xx отправляются в Sentry.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  constructor(private readonly logger: Logger) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<AuthedRequest>();
    const { status, body, headers } = this.toResponse(exception);

    if (status >= 500) {
      this.logger.error(
        { err: exception, route: req.route?.path ?? req.path, user_id: req.user?.id },
        'Необработанная ошибка',
      );
      Sentry.withScope((scope) => {
        // Только внутренний ID: Telegram ID и initData в Sentry не попадают (ТЗ 10.1).
        if (req.user) scope.setUser({ id: String(req.user.id) });
        Sentry.captureException(exception);
      });
    }
    for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
    res.status(status).json(body);
  }

  toResponse(exception: unknown): {
    status: number;
    body: ErrorBody;
    headers: Record<string, string>;
  } {
    if (exception instanceof AppError) {
      const error: ErrorBody['error'] = { code: exception.code, message: exception.message };
      if (exception.details !== undefined) error.details = exception.details;
      return { status: exception.status, body: { error }, headers: exception.headers };
    }
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const code = STATUS_CODES[status] ?? (status >= 500 ? 'INTERNAL_ERROR' : 'VALIDATION_ERROR');
      const message = status === 404 ? 'Маршрут не найден' : exception.message;
      return { status, body: { error: { code, message } }, headers: {} };
    }
    // body-parser: некорректный JSON или слишком большое тело.
    const e = exception as { type?: string; status?: number };
    if (e?.type === 'entity.parse.failed') {
      return {
        status: 400,
        body: { error: { code: 'VALIDATION_ERROR', message: 'Некорректный JSON' } },
        headers: {},
      };
    }
    if (e?.type === 'entity.too.large') {
      return {
        status: 413,
        body: { error: { code: 'FILE_TOO_LARGE', message: 'Слишком большой запрос' } },
        headers: {},
      };
    }
    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      body: { error: { code: 'INTERNAL_ERROR', message: 'Внутренняя ошибка сервера' } },
      headers: {},
    };
  }
}
