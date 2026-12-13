import { z } from 'zod';

export const API_PREFIX = '/api/v1';

/** Справочник кодов ошибок (декомпозиция, раздел «Соглашения»). */
export const ERROR_CODES = {
  VALIDATION_ERROR: [400, 422],
  UNAUTHORIZED: [401],
  TOKEN_EXPIRED: [401],
  INIT_DATA_INVALID: [401],
  INIT_DATA_EXPIRED: [401],
  USER_BLOCKED: [403],
  FORBIDDEN: [403],
  NOT_FOUND: [404],
  TOPIC_NOT_FOUND: [404],
  LESSON_NOT_FOUND: [404],
  ATTEMPT_NOT_FOUND: [404],
  REFERRAL_LINK_NOT_FOUND: [404],
  NICKNAME_TAKEN: [409],
  ONBOARDING_ALREADY_COMPLETED: [409],
  TOPIC_COMPLETED: [409],
  NOTHING_TO_REVIEW: [409],
  GRAMMAR_REVIEW_UNAVAILABLE: [409],
  ATTEMPT_NOT_ACTIVE: [409],
  LESSON_INCOMPLETE: [409],
  REFERRAL_CODE_TAKEN: [409],
  REFERRAL_LINK_ARCHIVED: [409],
  CONFIRMATION_REQUIRED: [400],
  ATTEMPT_EXPIRED: [410],
  PLACEMENT_TEST_EXPIRED: [410],
  FILE_TOO_LARGE: [413],
  NICKNAME_INVALID: [422],
  NICKNAME_PROFANITY: [422],
  REFERRAL_CODE_INVALID: [422],
  ATTRIBUTION_MISSING: [422],
  RATE_LIMITED: [429],
  INTERNAL_ERROR: [500],
  SERVICE_UNAVAILABLE: [503],
} as const satisfies Record<string, readonly number[]>;

export type ErrorCode = keyof typeof ERROR_CODES;
export const ERROR_CODE_LIST = Object.keys(ERROR_CODES) as ErrorCode[];

export const errorBodySchema = z.object({
  error: z.object({
    code: z.enum(ERROR_CODE_LIST as [ErrorCode, ...ErrorCode[]]),
    message: z.string(),
    details: z.unknown().optional(),
  }),
});
export type ErrorBody = z.infer<typeof errorBodySchema>;

export const LEVELS = ['A1', 'A2', 'B1', 'B2'] as const;
export const levelSchema = z.enum(LEVELS);
export type Level = z.infer<typeof levelSchema>;

export const GOALS = ['travel', 'work', 'study', 'self'] as const;
export const goalSchema = z.enum(GOALS);
export type Goal = z.infer<typeof goalSchema>;

export const DAILY_GOALS = [5, 10, 15] as const;
export const dailyGoalSchema = z.union([z.literal(5), z.literal(10), z.literal(15)]);
export type DailyGoalMinutes = z.infer<typeof dailyGoalSchema>;

export const ROLES = ['user', 'admin', 'content_manager'] as const;
export const roleSchema = z.enum(ROLES);
export type Role = z.infer<typeof roleSchema>;

export const PLATFORMS = [
  'android',
  'ios',
  'tdesktop',
  'macos',
  'weba',
  'webk',
  'web',
  'unigram',
  'unknown',
] as const;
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
