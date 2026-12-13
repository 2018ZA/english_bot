import { ERROR_CODES, type ErrorCode } from '@english-bot/api-contract';

/** Доменная ошибка с машиночитаемым кодом из справочника (BE-01). */
export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details?: unknown,
    readonly status: number = ERROR_CODES[code][0],
    readonly headers: Record<string, string> = {},
  ) {
    super(message);
  }
}

export const Errors = {
  validation: (details: unknown, status: 400 | 422 = 400, message = 'Некорректный запрос') =>
    new AppError('VALIDATION_ERROR', message, details, status),
  unauthorized: (message = 'Требуется авторизация') => new AppError('UNAUTHORIZED', message),
  forbidden: (message = 'Недостаточно прав') => new AppError('FORBIDDEN', message),
  notFound: (code: ErrorCode = 'NOT_FOUND', message = 'Не найдено') => new AppError(code, message),
};
