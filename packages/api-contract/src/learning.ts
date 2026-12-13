import { z } from 'zod';
import { dateSchema, dateTimeSchema } from './common';

export const ATTEMPT_KINDS = ['words', 'review', 'grammar', 'grammar_review'] as const;
export const attemptKindSchema = z.enum(ATTEMPT_KINDS);
export type AttemptKind = z.infer<typeof attemptKindSchema>;

/** Типы заданий плеера урока (FE-08). */
export const ITEM_TYPES = [
  'choice_en_ru',
  'choice_ru_en',
  'listening',
  'spell_letters',
  'fill_gap',
  'choose_form',
  'word_order',
  'find_error',
  'translate_choice',
] as const;
export const itemTypeSchema = z.enum(ITEM_TYPES);
export type ItemType = z.infer<typeof itemTypeSchema>;

/** Задания на узнавание и воспроизведение (ТЗ 15.1). */
export const RECOGNITION_TYPES = ['choice_en_ru', 'choice_ru_en', 'listening'] as const;
export const PRODUCTION_TYPES = ['spell_letters', 'fill_gap'] as const;

export const startSessionRequestSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('words'),
    topic_id: z.number().int().positive(),
    count: z.union([z.literal(5), z.literal(10), z.literal(15)]).default(10),
  }),
  z.strictObject({ kind: z.literal('review') }),
  z.strictObject({ kind: z.literal('grammar'), lesson_id: z.number().int().positive() }),
  z.strictObject({ kind: z.literal('grammar_review'), section_id: z.number().int().positive() }),
]);
export type StartSessionRequest = z.infer<typeof startSessionRequestSchema>;

export const introCardSchema = z.object({
  word_id: z.number().int(),
  /** Блок знакомства: карточки блока показываются перед первым заданием с тем же `block`. */
  block: z.number().int(),
  text_en: z.string(),
  ipa: z.string(),
  translations_ru: z.array(z.string()),
  part_of_speech: z.string(),
  audio_url: z.string().nullable(),
  image_url: z.string().nullable(),
  example: z
    .object({ text_en: z.string(), text_ru: z.string(), audio_url: z.string().nullable() })
    .nullable(),
});
export type IntroCard = z.infer<typeof introCardSchema>;

/**
 * Публичная часть задания: никогда не содержит правильного ответа (BE-10).
 * - choice_*, listening, choose_form, translate_choice: `options`
 * - spell_letters: `letters` (перемешанные буквы)
 * - word_order, find_error: `tokens`
 */
export const itemPayloadSchema = z.object({
  prompt: z.string().nullable(),
  hint: z.string().nullable().optional(),
  audio_url: z.string().nullable().optional(),
  options: z.array(z.string()).optional(),
  letters: z.array(z.string()).optional(),
  tokens: z.array(z.string()).optional(),
});
export type ItemPayload = z.infer<typeof itemPayloadSchema>;

export const attemptItemSchema = z.object({
  item_id: z.number().int(),
  position: z.number().int(),
  type: itemTypeSchema,
  word_id: z.number().int().nullable(),
  exercise_id: z.number().int().nullable(),
  is_retry: z.boolean(),
  block: z.number().int().nullable(),
  payload: itemPayloadSchema,
});
export type AttemptItem = z.infer<typeof attemptItemSchema>;

export const answeredItemSchema = z.object({
  item_id: z.number().int(),
  is_correct: z.boolean(),
  answer: z.string(),
  correct_answer: z.string(),
});

export const attemptSchema = z.object({
  attempt_id: z.number().int(),
  kind: attemptKindSchema,
  topic_id: z.number().int().nullable(),
  lesson_id: z.number().int().nullable(),
  section_id: z.number().int().nullable(),
  status: z.enum(['active', 'finished', 'expired']),
  started_at: dateTimeSchema,
  expires_at: dateTimeSchema,
  intro_cards: z.array(introCardSchema),
  items: z.array(attemptItemSchema),
  answered: z.array(answeredItemSchema),
  progress: z.object({ answered: z.number().int(), total: z.number().int() }),
});
export type Attempt = z.infer<typeof attemptSchema>;

export const activeSessionResponseSchema = z.object({ attempt: attemptSchema.nullable() });

export const answerRequestSchema = z.strictObject({
  item_id: z.number().int().positive(),
  answer: z.string().max(200),
  time_ms: z.number().int().min(0).max(3_600_000),
});
export type AnswerRequest = z.infer<typeof answerRequestSchema>;

export const answerResponseSchema = z.object({
  item_id: z.number().int(),
  is_correct: z.boolean(),
  /** Засчитано с одной опечаткой («Почти!»): клиент показывает правильное написание. */
  with_typo: z.boolean(),
  correct_answer: z.string(),
  explanation: z.string().nullable(),
  rule_ref: z.object({ lesson_id: z.number().int(), anchor: z.string() }).nullable(),
  xp_eligible: z.boolean(),
  retry_item: attemptItemSchema.nullable(),
  progress: z.object({ answered: z.number().int(), total: z.number().int() }),
});
export type AnswerResponse = z.infer<typeof answerResponseSchema>;

export const finishResponseSchema = z.object({
  attempt_id: z.number().int(),
  kind: attemptKindSchema,
  correct: z.number().int(),
  total: z.number().int(),
  accuracy: z.number(),
  passed: z.boolean(),
  xp_earned: z.number().int(),
  xp_capped: z.boolean(),
  words_introduced: z.array(z.object({ id: z.number().int(), text_en: z.string() })),
  words_learned: z.array(z.object({ id: z.number().int(), text_en: z.string() })),
  streak: z.object({ current: z.number().int(), best: z.number().int(), increased: z.boolean() }),
  daily_goal: z.object({
    minutes_done: z.number().int(),
    minutes_target: z.number().int(),
    met: z.boolean(),
  }),
});
export type FinishResponse = z.infer<typeof finishResponseSchema>;

// --- Рейтинг ------------------------------------------------------------------------------------

export const leaderboardPeriodSchema = z.enum(['week', 'month', 'all']);
export type LeaderboardPeriod = z.infer<typeof leaderboardPeriodSchema>;
export const leaderboardQuerySchema = z.strictObject({
  period: leaderboardPeriodSchema.default('week'),
});

export const leaderboardResponseSchema = z.object({
  period: leaderboardPeriodSchema,
  period_start: dateSchema.nullable(),
  updated_at: dateTimeSchema,
  items: z.array(
    z.object({
      rank: z.number().int(),
      nickname: z.string(),
      avatar_seed: z.string(),
      xp: z.number().int(),
      is_me: z.boolean(),
    }),
  ),
  me: z.object({ rank: z.number().int().nullable(), xp: z.number().int(), hidden: z.boolean() }),
});
export type LeaderboardResponse = z.infer<typeof leaderboardResponseSchema>;
