/**
 * Drizzle-описание таблиц для типобезопасных запросов. Источник истины схемы — SQL-миграции
 * в `migrations/`; соответствие проверяет интеграционный тест schema-drift.
 */
import {
  bigint,
  bigserial,
  boolean,
  date,
  doublePrecision,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

const id = () => bigserial('id', { mode: 'number' }).primaryKey();
const big = (name: string) => bigint(name, { mode: 'number' });
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });
const created = () => ts('created_at').notNull().defaultNow();
const updated = () => ts('updated_at').notNull().defaultNow();

export const referralLinks = pgTable('referral_links', {
  id: id(),
  code: text('code').notNull(),
  name: text('name').notNull(),
  channel: text('channel').notNull(),
  comment: text('comment'),
  status: text('status').notNull().default('active'),
  expiresAt: ts('expires_at'),
  createdBy: big('created_by'),
  createdAt: created(),
  updatedAt: updated(),
});

export const users = pgTable('users', {
  id: id(),
  telegramId: big('telegram_id'),
  nickname: text('nickname'),
  avatarSeed: text('avatar_seed'),
  role: text('role').notNull().default('user'),
  level: text('level').notNull().default('A1'),
  goal: text('goal'),
  dailyGoalMin: smallint('daily_goal_min').notNull().default(10),
  timezone: text('timezone').notNull().default('Europe/Moscow'),
  reminderTime: text('reminder_time'),
  remindersEnabled: boolean('reminders_enabled').notNull().default(false),
  leaderboardVisible: boolean('leaderboard_visible').notNull().default(true),
  acquisitionSource: text('acquisition_source').notNull().default('organic'),
  referralLinkId: big('referral_link_id'),
  onboardingCompletedAt: ts('onboarding_completed_at'),
  xpTotal: integer('xp_total').notNull().default(0),
  currentStreak: integer('current_streak').notNull().default(0),
  bestStreak: integer('best_streak').notNull().default(0),
  lastStreakDate: date('last_streak_date', { mode: 'string' }),
  lifecycleState: text('lifecycle_state').notNull().default('active'),
  isBlocked: boolean('is_blocked').notNull().default(false),
  botBlocked: boolean('bot_blocked').notNull().default(false),
  firstSeenAt: ts('first_seen_at').notNull().defaultNow(),
  lastActiveAt: ts('last_active_at'),
  deletedAt: ts('deleted_at'),
  createdAt: created(),
  updatedAt: updated(),
});
export type UserRow = typeof users.$inferSelect;

export const topics = pgTable('topics', {
  id: id(),
  slug: text('slug').notNull(),
  titleRu: text('title_ru').notNull(),
  descriptionRu: text('description_ru').notNull().default(''),
  icon: text('icon').notNull().default(''),
  level: text('level').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
  isPublished: boolean('is_published').notNull().default(false),
  createdAt: created(),
  updatedAt: updated(),
});

export const words = pgTable('words', {
  id: id(),
  key: text('key').notNull(),
  textEn: text('text_en').notNull(),
  ipa: text('ipa').notNull(),
  translationsRu: text('translations_ru').array().notNull(),
  partOfSpeech: text('part_of_speech').notNull(),
  level: text('level').notNull(),
  frequencyRank: integer('frequency_rank').notNull(),
  audioUrl: text('audio_url'),
  imageUrl: text('image_url'),
  sourceName: text('source_name').notNull(),
  license: text('license').notNull(),
  author: text('author'),
  sourceUrl: text('source_url').notNull(),
  isPublished: boolean('is_published').notNull().default(true),
  createdAt: created(),
  updatedAt: updated(),
});

export const wordExamples = pgTable('word_examples', {
  id: id(),
  wordId: big('word_id').notNull(),
  textEn: text('text_en').notNull(),
  textRu: text('text_ru').notNull(),
  audioUrl: text('audio_url'),
  sourceName: text('source_name').notNull(),
  license: text('license').notNull(),
  author: text('author'),
  sourceUrl: text('source_url').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: created(),
  updatedAt: updated(),
});

export const topicWords = pgTable(
  'topic_words',
  {
    topicId: big('topic_id').notNull(),
    wordId: big('word_id').notNull(),
    sortOrder: integer('sort_order').notNull(),
  },
  (t) => [primaryKey({ columns: [t.topicId, t.wordId] })],
);

export const grammarSections = pgTable('grammar_sections', {
  id: id(),
  type: text('type').notNull(),
  titleRu: text('title_ru').notNull(),
  sortOrder: integer('sort_order').notNull(),
  cheatsheetMd: text('cheatsheet_md').notNull().default(''),
  createdAt: created(),
  updatedAt: updated(),
});

export const grammarLessons = pgTable('grammar_lessons', {
  id: id(),
  sectionId: big('section_id').notNull(),
  slug: text('slug').notNull(),
  title: text('title').notNull(),
  theoryMd: text('theory_md').notNull(),
  level: text('level').notNull(),
  sortOrder: integer('sort_order').notNull(),
  isComparison: boolean('is_comparison').notNull().default(false),
  isPublished: boolean('is_published').notNull().default(true),
  createdAt: created(),
  updatedAt: updated(),
});

export const exercises = pgTable('exercises', {
  id: id(),
  key: text('key').notNull(),
  lessonId: big('lesson_id'),
  purpose: text('purpose').notNull(),
  level: text('level'),
  type: text('type').notNull(),
  prompt: text('prompt').notNull(),
  options: jsonb('options').$type<string[]>().notNull(),
  answers: jsonb('answers').$type<string[]>().notNull(),
  explanation: text('explanation').notNull(),
  ruleAnchor: text('rule_anchor'),
  isPublished: boolean('is_published').notNull().default(true),
  createdAt: created(),
  updatedAt: updated(),
});

export const userWords = pgTable(
  'user_words',
  {
    userId: big('user_id').notNull(),
    wordId: big('word_id').notNull(),
    status: text('status').notNull(),
    fsrsState: smallint('fsrs_state').notNull(),
    stability: doublePrecision('stability').notNull(),
    difficulty: doublePrecision('difficulty').notNull(),
    reps: integer('reps').notNull().default(0),
    lapses: integer('lapses').notNull().default(0),
    learningSteps: integer('learning_steps').notNull().default(0),
    scheduledDays: integer('scheduled_days').notNull().default(0),
    dueAt: ts('due_at').notNull(),
    correctStreak: integer('correct_streak').notNull().default(0),
    lastCorrectDate: date('last_correct_date', { mode: 'string' }),
    lastReviewedAt: ts('last_reviewed_at'),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.wordId] })],
);

export const userGrammarProgress = pgTable(
  'user_grammar_progress',
  {
    userId: big('user_id').notNull(),
    lessonId: big('lesson_id').notNull(),
    status: text('status').notNull(),
    bestAccuracy: numeric('best_accuracy', { precision: 5, scale: 4, mode: 'number' }).notNull(),
    attempts: integer('attempts').notNull().default(0),
    passedAt: ts('passed_at'),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.lessonId] })],
);

export const lessonAttempts = pgTable('lesson_attempts', {
  id: id(),
  userId: big('user_id').notNull(),
  kind: text('kind').notNull(),
  topicId: big('topic_id'),
  lessonId: big('lesson_id'),
  sectionId: big('section_id'),
  status: text('status').notNull().default('active'),
  startedAt: ts('started_at').notNull(),
  expiresAt: ts('expires_at').notNull(),
  finishedAt: ts('finished_at'),
  correct: integer('correct'),
  total: integer('total'),
  xpEarned: integer('xp_earned'),
  passed: boolean('passed'),
  result: jsonb('result'),
  createdAt: created(),
  updatedAt: updated(),
});
export type AttemptRow = typeof lessonAttempts.$inferSelect;

export const attemptItems = pgTable('attempt_items', {
  id: id(),
  attemptId: big('attempt_id').notNull(),
  position: integer('position').notNull(),
  type: text('type').notNull(),
  wordId: big('word_id'),
  exerciseId: big('exercise_id'),
  payload: jsonb('payload').notNull(),
  correctAnswers: jsonb('correct_answers').$type<string[]>().notNull(),
  explanation: text('explanation'),
  ruleAnchor: text('rule_anchor'),
  isRetry: boolean('is_retry').notNull().default(false),
  block: smallint('block'),
  retryOf: big('retry_of'),
  createdAt: created(),
});
export type AttemptItemRow = typeof attemptItems.$inferSelect;

export const answers = pgTable('answers', {
  id: id(),
  attemptId: big('attempt_id').notNull(),
  attemptItemId: big('attempt_item_id').notNull(),
  answer: text('answer').notNull(),
  isCorrect: boolean('is_correct').notNull(),
  withTypo: boolean('with_typo').notNull().default(false),
  timeMs: integer('time_ms').notNull(),
  xpEligible: boolean('xp_eligible').notNull(),
  answeredAt: ts('answered_at').notNull(),
});
export type AnswerRow = typeof answers.$inferSelect;

export const xpLedger = pgTable('xp_ledger', {
  id: id(),
  userId: big('user_id').notNull(),
  amount: integer('amount').notNull(),
  reason: text('reason').notNull(),
  attemptId: big('attempt_id'),
  createdAt: created(),
});

export const reviewLogs = pgTable('review_logs', {
  id: id(),
  userId: big('user_id').notNull(),
  wordId: big('word_id').notNull(),
  attemptId: big('attempt_id'),
  rating: text('rating').notNull(),
  stateBefore: smallint('state_before').notNull(),
  elapsedDays: integer('elapsed_days').notNull(),
  scheduledDays: integer('scheduled_days').notNull(),
  reviewedAt: ts('reviewed_at').notNull(),
});

export const userDailyStats = pgTable(
  'user_daily_stats',
  {
    userId: big('user_id').notNull(),
    date: date('date', { mode: 'string' }).notNull(),
    xp: integer('xp').notNull().default(0),
    lessons: integer('lessons').notNull().default(0),
    wordsLearned: integer('words_learned').notNull().default(0),
    studySeconds: integer('study_seconds').notNull().default(0),
    correct: integer('correct').notNull().default(0),
    total: integer('total').notNull().default(0),
    goalMet: boolean('goal_met').notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.userId, t.date] })],
);

export const leaderboardPeriods = pgTable(
  'leaderboard_periods',
  {
    periodType: text('period_type').notNull(),
    periodStart: date('period_start', { mode: 'string' }).notNull(),
    userId: big('user_id').notNull(),
    xp: integer('xp').notNull(),
    rank: integer('rank').notNull(),
    reachedAt: ts('reached_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.periodType, t.periodStart, t.userId] })],
);

export const referralEvents = pgTable('referral_events', {
  id: id(),
  linkId: big('link_id').notNull(),
  userId: big('user_id'),
  type: text('type').notNull(),
  isNewUser: boolean('is_new_user'),
  uaClass: text('ua_class'),
  createdAt: created(),
});

export const events = pgTable(
  'events',
  {
    id: bigserial('id', { mode: 'number' }).notNull(),
    userId: big('user_id'),
    name: text('name').notNull(),
    appSessionId: uuid('app_session_id'),
    occurredAt: ts('occurred_at').notNull(),
    receivedAt: ts('received_at').notNull().defaultNow(),
    props: jsonb('props').notNull().default({}),
    source: text('source').notNull(),
  },
  (t) => [primaryKey({ columns: [t.id, t.occurredAt] })],
);

export const appSessions = pgTable('app_sessions', {
  appSessionId: uuid('app_session_id').primaryKey(),
  userId: big('user_id').notNull(),
  platform: text('platform').notNull().default('unknown'),
  startedAt: ts('started_at').notNull(),
  lastEventAt: ts('last_event_at').notNull(),
  endedAt: ts('ended_at'),
  foregroundSeconds: integer('foreground_seconds').notNull().default(0),
  durationS: integer('duration_s'),
});

export const userActivityHourly = pgTable(
  'user_activity_hourly',
  {
    userId: big('user_id').notNull(),
    hourUtc: ts('hour_utc').notNull(),
    eventsCount: integer('events_count').notNull().default(0),
    learningEvents: integer('learning_events').notNull().default(0),
    lessonsCompleted: integer('lessons_completed').notNull().default(0),
    foregroundSeconds: integer('foreground_seconds').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.userId, t.hourUtc] })],
);

export const userLifecycleEvents = pgTable('user_lifecycle_events', {
  id: id(),
  userId: big('user_id').notNull(),
  type: text('type').notNull(),
  date: date('date', { mode: 'string' }).notNull(),
  createdAt: created(),
});

export const adminAuditLog = pgTable('admin_audit_log', {
  id: id(),
  adminUserId: big('admin_user_id'),
  action: text('action').notNull(),
  targetType: text('target_type'),
  targetId: text('target_id'),
  payload: jsonb('payload').notNull().default({}),
  createdAt: created(),
});

export const settings = pgTable('settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  updatedAt: updated(),
});

export const suspiciousActivity = pgTable('suspicious_activity', {
  id: id(),
  userId: big('user_id').notNull(),
  type: text('type').notNull(),
  details: jsonb('details').notNull().default({}),
  createdAt: created(),
});

export const contentImports = pgTable('content_imports', {
  id: id(),
  adminUserId: big('admin_user_id'),
  type: text('type').notNull(),
  fileName: text('file_name').notNull(),
  dryRun: boolean('dry_run').notNull(),
  status: text('status').notNull(),
  counts: jsonb('counts').notNull(),
  errors: jsonb('errors').notNull().default([]),
  audioStatus: text('audio_status').notNull().default('none'),
  audioPending: integer('audio_pending').notNull().default(0),
  audioFailed: jsonb('audio_failed').notNull().default([]),
  createdAt: created(),
});

export const jobState = pgTable('job_state', {
  name: text('name').primaryKey(),
  lastSuccessAt: ts('last_success_at').notNull(),
  details: jsonb('details').notNull().default({}),
});
