import { z } from 'zod';
import {
  dailyGoalSchema,
  dateSchema,
  dateTimeSchema,
  goalSchema,
  levelSchema,
  platformSchema,
  reminderTimeSchema,
  roleSchema,
  timezoneSchema,
} from './common';

export const NICKNAME_MIN = 3;
export const NICKNAME_MAX = 20;
/** Буквы (кириллица, латиница), цифры, пробел, дефис, подчёркивание; без пробелов по краям (BE-05). */
export const NICKNAME_PATTERN =
  /^[0-9A-Za-zА-Яа-яЁё_-](?:[0-9A-Za-zА-Яа-яЁё _-]*[0-9A-Za-zА-Яа-яЁё_-])?$/;

export const featuresSchema = z.object({ reminders: z.boolean() });

/** Профиль пользователя. Telegram ID наружу не отдаётся никогда (ТЗ 10.1). */
export const userSchema = z.object({
  id: z.number().int(),
  nickname: z.string(),
  avatar_seed: z.string(),
  role: roleSchema,
  level: levelSchema,
  goal: goalSchema.nullable(),
  daily_goal_min: dailyGoalSchema,
  timezone: z.string(),
  reminder_time: z.string().nullable(),
  reminders_enabled: z.boolean(),
  leaderboard_visible: z.boolean(),
  onboarding_completed: z.boolean(),
  xp_total: z.number().int(),
  streak: z.object({ current: z.number().int(), best: z.number().int() }),
  features: featuresSchema,
});
export type User = z.infer<typeof userSchema>;

// --- POST /auth ---------------------------------------------------------------------------------

export const authRequestSchema = z.strictObject({
  app_session_id: z.uuid(),
  platform: platformSchema.optional(),
});
export type AuthRequest = z.infer<typeof authRequestSchema>;

export const authResponseSchema = z.object({
  access_token: z.string(),
  expires_in: z.number().int(),
  expires_at: dateTimeSchema,
  user: userSchema,
  is_new: z.boolean(),
  onboarding_required: z.boolean(),
});
export type AuthResponse = z.infer<typeof authResponseSchema>;

// --- PATCH /me ----------------------------------------------------------------------------------

export const patchMeRequestSchema = z
  .strictObject({
    nickname: z.string(),
    level: levelSchema,
    goal: goalSchema,
    daily_goal_min: dailyGoalSchema,
    timezone: timezoneSchema,
    reminder_time: reminderTimeSchema,
    reminders_enabled: z.boolean(),
    leaderboard_visible: z.boolean(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'Нет полей для изменения' });
export type PatchMeRequest = z.infer<typeof patchMeRequestSchema>;

export const deleteMeRequestSchema = z.strictObject({ confirm: z.boolean().optional() });

// --- Онбординг ----------------------------------------------------------------------------------

export const placementQuestionSchema = z.object({
  question_id: z.number().int(),
  prompt: z.string(),
  options: z.array(z.string()),
});

export const placementTestResponseSchema = z.object({
  test_id: z.string(),
  expires_at: dateTimeSchema,
  questions: z.array(placementQuestionSchema),
});
export type PlacementTestResponse = z.infer<typeof placementTestResponseSchema>;

export const onboardingRequestSchema = z.discriminatedUnion('skipped', [
  z.strictObject({ skipped: z.literal(true) }),
  z.strictObject({
    skipped: z.literal(false),
    goal: goalSchema,
    daily_goal_min: dailyGoalSchema,
    level: levelSchema.optional(),
    placement: z
      .strictObject({
        test_id: z.string().min(1).max(512),
        answers: z
          .array(z.strictObject({ question_id: z.number().int(), answer: z.string().max(200) }))
          .max(20),
      })
      .optional(),
  }),
]);
export type OnboardingRequest = z.infer<typeof onboardingRequestSchema>;

export const recommendedTopicSchema = z.object({
  id: z.number().int(),
  title: z.string(),
  level: levelSchema,
  progress_pct: z.number().int(),
});

export const onboardingResponseSchema = z.object({
  level: levelSchema,
  placement_result: z
    .object({
      correct: z.number().int(),
      total: z.number().int(),
      by_level: z.object({ A1: z.number().int(), A2: z.number().int(), B1: z.number().int() }),
    })
    .nullable(),
  recommended_topic: recommendedTopicSchema.nullable(),
  user: userSchema,
});
export type OnboardingResponse = z.infer<typeof onboardingResponseSchema>;

// --- GET /me/stats ------------------------------------------------------------------------------

export const statsRangeSchema = z.enum(['7d', '30d', '90d']);
export const statsQuerySchema = z.strictObject({ range: statsRangeSchema.default('7d') });

export const statsResponseSchema = z.object({
  range: statsRangeSchema,
  level: levelSchema,
  xp_total: z.number().int(),
  streak: z.object({ current: z.number().int(), best: z.number().int() }),
  words_learned: z.number().int(),
  grammar_lessons_passed: z.number().int(),
  leaderboard_rank: z.object({ week: z.number().int().nullable() }),
  accuracy: z.object({ d7: z.number().nullable(), d30: z.number().nullable() }),
  xp_by_day: z.array(z.object({ date: dateSchema, xp: z.number().int() })),
  activity_calendar: z.array(
    z.object({ date: dateSchema, lessons: z.number().int(), xp: z.number().int() }),
  ),
  progress: z.object({
    topics: z.array(
      z.object({ topic_id: z.number().int(), title: z.string(), progress_pct: z.number().int() }),
    ),
    grammar: z.array(
      z.object({
        section: z.enum(['tenses', 'modals']),
        lessons_passed: z.number().int(),
        lessons_total: z.number().int(),
        progress_pct: z.number().int(),
      }),
    ),
  }),
});
export type StatsResponse = z.infer<typeof statsResponseSchema>;

// --- GET /home ----------------------------------------------------------------------------------

export const dailyPlanStepSchema = z.discriminatedUnion('step', [
  z.object({ step: z.literal('review'), count: z.number().int() }),
  z.object({ step: z.literal('words'), topic_id: z.number().int(), count: z.number().int() }),
  z.object({ step: z.literal('grammar'), lesson_id: z.number().int() }),
  z.object({ step: z.literal('grammar_review'), section_id: z.number().int() }),
]);
export type DailyPlanStep = z.infer<typeof dailyPlanStepSchema>;

export const homeResponseSchema = z.object({
  nickname: z.string(),
  avatar_seed: z.string(),
  daily_goal: z.object({
    minutes_done: z.number().int(),
    minutes_target: z.number().int(),
    met: z.boolean(),
  }),
  streak: z.object({ current: z.number().int(), best: z.number().int(), at_risk: z.boolean() }),
  review_due_count: z.number().int(),
  active_session: z
    .object({
      attempt_id: z.number().int(),
      kind: z.enum(['words', 'review', 'grammar', 'grammar_review']),
      answered: z.number().int(),
      total: z.number().int(),
      expires_at: dateTimeSchema,
    })
    .nullable(),
  recommended_topic: recommendedTopicSchema.nullable(),
  level_up_suggestion: z.boolean(),
  next_level: levelSchema.nullable(),
  next_grammar_lesson: z
    .object({ id: z.number().int(), title: z.string(), section: z.enum(['tenses', 'modals']) })
    .nullable(),
  daily_plan: z.array(dailyPlanStepSchema),
});
export type HomeResponse = z.infer<typeof homeResponseSchema>;

export const reviewDueResponseSchema = z.object({
  count: z.number().int(),
  items: z.array(
    z.object({
      id: z.number().int(),
      text_en: z.string(),
      translations_ru: z.array(z.string()),
      due_at: dateTimeSchema,
    }),
  ),
});
export type ReviewDueResponse = z.infer<typeof reviewDueResponseSchema>;
