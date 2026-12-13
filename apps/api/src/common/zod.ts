import {
  type ArgumentMetadata,
  type PipeTransform,
  createParamDecorator,
  type ExecutionContext,
} from '@nestjs/common';
import type { Request } from 'express';
import type { z } from 'zod';
import { Errors } from './app-error';

/** Элемент details ошибки валидации (формат примера BE-01). */
export interface FieldIssue {
  field: string;
  issue: string;
}

export function issuesToDetails(error: z.ZodError): FieldIssue[] {
  return error.issues.map((i) => ({
    field:
      i.path.map(String).join('.') ||
      (i.code === 'unrecognized_keys' ? (i as { keys: string[] }).keys.join(',') : '(body)'),
    issue: i.message,
  }));
}

/**
 * Структурные ошибки (типы, лишние/отсутствующие поля) → 400; значения вне диапазона → 422
 * (декомпозиция, «Соглашения»).
 */
export function validationStatus(error: z.ZodError): 400 | 422 {
  return error.issues.some(isStructural) ? 400 : 422;
}

/**
 * Объединение литералов (например, daily_goal_min ∈ {5, 10, 15}) с неверным значением — ошибка
 * значения (422); неверный тип или неизвестный дискриминатор — структурная (400).
 */
function isStructural(issue: z.core.$ZodIssue): boolean {
  if (issue.code === 'invalid_type' || issue.code === 'unrecognized_keys') return true;
  if (issue.code !== 'invalid_union') return false;
  const branches = (issue as { errors?: z.core.$ZodIssue[][] }).errors ?? [];
  if (branches.length === 0) return true;
  return branches.some((branch) => branch.some(isStructural));
}

export function parseOrThrow<T extends z.ZodType>(
  schema: T,
  value: unknown,
  forceStatus?: 400 | 422,
): z.infer<T> {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw Errors.validation(
      issuesToDetails(result.error),
      forceStatus ?? validationStatus(result.error),
    );
  }
  return result.data;
}

export class ZodPipe<T extends z.ZodType> implements PipeTransform {
  constructor(
    private readonly schema: T,
    private readonly forceStatus?: 400 | 422,
  ) {}
  transform(value: unknown, _meta: ArgumentMetadata): z.infer<T> {
    return parseOrThrow(this.schema, value ?? {}, this.forceStatus);
  }
}

/** Тело запроса, провалидированное схемой контракта. */
export const ZBody = <T extends z.ZodType>(schema: T, forceStatus?: 400 | 422) =>
  createParamDecorator((_: unknown, ctx: ExecutionContext) =>
    parseOrThrow(schema, ctx.switchToHttp().getRequest<Request>().body ?? {}, forceStatus),
  )();

/** Query-параметры: ошибки значений (диапазоны, форматы) — 422, лишние параметры — 400. */
export const ZQuery = <T extends z.ZodType>(schema: T, forceStatus?: 400 | 422) =>
  createParamDecorator((_: unknown, ctx: ExecutionContext) =>
    parseOrThrow(schema, { ...ctx.switchToHttp().getRequest<Request>().query }, forceStatus),
  )();

export const IdParam = (name = 'id') =>
  createParamDecorator((_: unknown, ctx: ExecutionContext) => {
    const raw = ctx.switchToHttp().getRequest<Request>().params[name];
    const id = Number(raw);
    if (!Number.isSafeInteger(id) || id <= 0)
      throw Errors.validation([{ field: name, issue: 'Ожидается положительное целое число' }]);
    return id;
  })();
