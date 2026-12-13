import { z } from 'zod';
import { SCREENS, type SERVER_EVENTS, type CLIENT_EVENTS, MAX_EVENTS_PER_BATCH } from './constants';
import { dateTimeSchema } from './common';

export type Screen = (typeof SCREENS)[number];

export type ServerEventName = (typeof SERVER_EVENTS)[number];

export type ClientEventName = (typeof CLIENT_EVENTS)[number];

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
