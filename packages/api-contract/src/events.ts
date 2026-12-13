import { z } from 'zod';
import { dateTimeSchema } from './common';

/** Экраны Mini App для события screen_view (FE-12). Список фиксирован и проверяется типами. */
export const SCREENS = [
  'onboarding_goal',
  'onboarding_level',
  'onboarding_test',
  'onboarding_daily_goal',
  'home',
  'catalog',
  'topic',
  'grammar_section',
  'lesson_theory',
  'cheatsheet',
  'exercise',
  'lesson_result',
  'leaderboard',
  'profile',
  'settings',
  'sources',
  'privacy',
  'admin',
] as const;
export type Screen = (typeof SCREENS)[number];

/** Серверные события (AN-01). Пишутся в той же транзакции, что и бизнес-действие. */
export const SERVER_EVENTS = [
  'user_registered',
  'app_open',
  'onboarding_completed',
  'lesson_started',
  'lesson_completed',
  'answer_submitted',
  'streak_updated',
  'level_changed',
  'referral_open',
  'referral_signup',
  'bot_blocked',
  'bot_unblocked',
  'account_deleted',
] as const;
export type ServerEventName = (typeof SERVER_EVENTS)[number];

/** Клиент может отправлять только эти события. */
export const CLIENT_EVENTS = ['screen_view', 'session_heartbeat'] as const;
export type ClientEventName = (typeof CLIENT_EVENTS)[number];

export const HEARTBEAT_INTERVAL_S = 30;
export const MAX_EVENTS_PER_BATCH = 50;

/**
 * Событие принимается «как есть», а допустимость имени и props проверяется поштучно:
 * неверные события отклоняются, не ломая пакет (AN-01).
 */
export const clientEventSchema = z.object({
  name: z.string().max(64),
  app_session_id: z.uuid(),
  client_ts: dateTimeSchema,
  props: z.record(z.string(), z.unknown()).default({}),
});
export type ClientEvent = z.infer<typeof clientEventSchema>;

export const clientEventsRequestSchema = z.strictObject({
  events: z.array(z.unknown()).min(1).max(MAX_EVENTS_PER_BATCH),
});

export const clientEventsResponseSchema = z.object({
  accepted: z.number().int(),
  rejected: z.number().int(),
});

/** Строгие схемы props допустимых клиентских событий. */
export const clientEventPropsSchemas = {
  screen_view: z.strictObject({ screen: z.enum(SCREENS) }),
  session_heartbeat: z.strictObject({}),
} as const;
