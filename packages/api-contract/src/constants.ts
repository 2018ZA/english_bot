/**
 * Константы контракта без зависимостей: их можно импортировать во фронтенд, не затягивая zod
 * в бандл (`@english-bot/api-contract/client`).
 */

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

export const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const;

/** Разделы грамматики (совпадает с GRAMMAR_SECTIONS из @english-bot/content-schema). */
export const GRAMMAR_SECTION_TYPES = [
  'basics',
  'tenses',
  'modals',
  'nouns',
  'pronouns',
  'adjectives',
  'prepositions',
  'verb-patterns',
  'passive',
  'conditionals',
  'reported-speech',
  'clauses',
  'word-formation',
  'advanced',
  'phrasal-verbs',
] as const;

export const GOALS = ['travel', 'work', 'study', 'self'] as const;

export const DAILY_GOALS = [5, 10, 15] as const;

export const ROLES = ['user', 'admin', 'content_manager'] as const;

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

/** Клиент может отправлять только эти события. */
export const CLIENT_EVENTS = ['screen_view', 'session_heartbeat'] as const;

export const HEARTBEAT_INTERVAL_S = 30;

export const MAX_EVENTS_PER_BATCH = 50;

export const NICKNAME_MIN = 3;

export const NICKNAME_MAX = 20;
/** Буквы (кириллица, латиница), цифры, пробел, дефис, подчёркивание; без пробелов по краям (BE-05). */
export const NICKNAME_PATTERN =
  /^[0-9A-Za-zА-Яа-яЁё_-](?:[0-9A-Za-zА-Яа-яЁё _-]*[0-9A-Za-zА-Яа-яЁё_-])?$/;

export const ATTEMPT_KINDS = ['words', 'review', 'grammar', 'grammar_review'] as const;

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

/** Задания на узнавание и воспроизведение (ТЗ 15.1). */
export const RECOGNITION_TYPES = ['choice_en_ru', 'choice_ru_en', 'listening'] as const;

export const PRODUCTION_TYPES = ['spell_letters', 'fill_gap'] as const;

export const GRANULARITIES = ['hour', 'day', 'week', 'month', 'year'] as const;

export const OVERVIEW_METRICS = [
  'dau_avg',
  'wau',
  'mau',
  'new_users',
  'churned_users',
  'returned_users',
  'churn_rate',
  'lessons_completed',
  'avg_time_per_user_s',
  'bot_blocked_users',
  'total_users',
] as const;

export const ACTIVITY_METRICS = [
  'active_users',
  'wau_rolling',
  'mau_rolling',
  'lessons_completed',
  'sessions',
  'avg_time_per_user_s',
] as const;

export const ACQUISITION_SOURCES = ['organic', 'referral', 'organic_inactive_link'] as const;

export const RETENTION_DAYS = [1, 7, 14, 30, 60, 90] as const;

export const REFERRAL_CHANNELS = ['telegram_channel', 'blogger', 'ads', 'other'] as const;

export const REFERRAL_STATUSES = ['active', 'paused', 'archived'] as const;

export const REFERRAL_CODE_PATTERN = /^[A-Za-z0-9_-]{8,12}$/;

export const REFERRAL_SORT_FIELDS = [
  'name',
  'channel',
  'code',
  'status',
  'created_at',
  'opens',
  'unique_users',
  'new_users',
  'activated',
  'retention_d7',
] as const;

export const EXPORT_REPORTS = [
  'overview',
  'activity',
  'activity-distribution',
  'users-flow',
  'users-sources',
  'retention',
  'referral-links',
  'referral-link-stats',
] as const;
