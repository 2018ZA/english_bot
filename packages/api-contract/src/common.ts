import { z } from 'zod';
import { ERROR_CODE_LIST, type ErrorCode, GOALS, LEVELS, PLATFORMS, ROLES } from './constants';

export const errorBodySchema = z.object({
  error: z.object({
    code: z.enum(ERROR_CODE_LIST as [ErrorCode, ...ErrorCode[]]),
    message: z.string(),
    details: z.unknown().optional(),
  }),
});
export type ErrorBody = z.infer<typeof errorBodySchema>;

export const levelSchema = z.enum(LEVELS);
export type Level = z.infer<typeof levelSchema>;

export const goalSchema = z.enum(GOALS);
export type Goal = z.infer<typeof goalSchema>;

export const dailyGoalSchema = z.union([z.literal(5), z.literal(10), z.literal(15)]);
export type DailyGoalMinutes = z.infer<typeof dailyGoalSchema>;

export const roleSchema = z.enum(ROLES);
export type Role = z.infer<typeof roleSchema>;

export const platformSchema = z.enum(PLATFORMS).catch('unknown');

/** Дата без времени: YYYY-MM-DD. */
export const dateSchema = z.iso.date();
/** Дата-время в UTC, ISO 8601. */
export const dateTimeSchema = z.iso.datetime({ offset: false });

export const idSchema = z.coerce.number().int().positive();

export const paginationQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).default(1),
  page_size: z.coerce.number().int().min(1).max(100).default(20),
});

/** Страница списка: `{items, page, page_size, total}`. */
export interface Paginated<T> {
  items: T[];
  page: number;
  page_size: number;
  total: number;
}

export function paginated<T extends z.ZodType>(item: T) {
  return z.object({
    items: z.array(item),
    page: z.number().int(),
    page_size: z.number().int(),
    total: z.number().int(),
  });
}

/** Регулярное выражение IANA-часового пояса проверяется на сервере через Intl. */
export const timezoneSchema = z
  .string()
  .min(1)
  .max(64)
  .refine(isValidTimezone, { message: 'Неизвестный часовой пояс IANA' });

export function isValidTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return tz.includes('/') || tz === 'UTC';
  } catch {
    return false;
  }
}

export const reminderTimeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Формат HH:MM');
