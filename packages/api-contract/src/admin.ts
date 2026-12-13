import { z } from 'zod';
import { dateSchema, dateTimeSchema, paginationQuerySchema, roleSchema } from './common';

// --- Вход в админку через Telegram Login Widget (ADM-01) ----------------------------------------

export const telegramLoginRequestSchema = z.strictObject({
  id: z.number().int().positive(),
  first_name: z.string().max(256).optional(),
  last_name: z.string().max(256).optional(),
  username: z.string().max(256).optional(),
  photo_url: z.string().max(2048).optional(),
  auth_date: z.number().int().positive(),
  hash: z.string().regex(/^[0-9a-f]{64}$/),
});
export type TelegramLoginRequest = z.infer<typeof telegramLoginRequestSchema>;

export const adminLoginResponseSchema = z.object({
  access_token: z.string(),
  expires_in: z.number().int(),
  admin: z.object({ id: z.number().int(), role: roleSchema, nickname: z.string() }),
});

// --- Периоды и фильтры ---------------------------------------------------------------------------

export const GRANULARITIES = ['hour', 'day', 'week', 'month', 'year'] as const;
export const granularitySchema = z.enum(GRANULARITIES);
export type Granularity = z.infer<typeof granularitySchema>;

export const periodQuerySchema = z.strictObject({ from: dateSchema, to: dateSchema });

export const metricValueSchema = z.object({
  value: z.number().nullable(),
  previous: z.number().nullable(),
  change_pct: z.number().nullable(),
});
export type MetricValue = z.infer<typeof metricValueSchema>;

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
export type OverviewMetric = (typeof OVERVIEW_METRICS)[number];

export const overviewResponseSchema = z.object({
  period: z.object({ from: dateSchema, to: dateSchema }),
  previous_period: z.object({ from: dateSchema, to: dateSchema }),
  timezone: z.string(),
  metrics: z.record(z.enum(OVERVIEW_METRICS), metricValueSchema),
  dau_series: z.array(z.object({ date: dateSchema, value: z.number() })),
  flow_series: z.array(
    z.object({ date: dateSchema, new: z.number(), churned: z.number(), returned: z.number() }),
  ),
  data_updated_at: dateTimeSchema.nullable(),
});
export type OverviewResponse = z.infer<typeof overviewResponseSchema>;

export const ACTIVITY_METRICS = [
  'active_users',
  'wau_rolling',
  'mau_rolling',
  'lessons_completed',
  'sessions',
  'avg_time_per_user_s',
] as const;
export const activityMetricSchema = z.enum(ACTIVITY_METRICS);
export type ActivityMetric = z.infer<typeof activityMetricSchema>;

export const activityQuerySchema = periodQuerySchema.extend({
  metric: activityMetricSchema.default('active_users'),
  granularity: granularitySchema.default('day'),
  compare: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
});

export const seriesPointSchema = z.object({
  start: z.string(),
  value: z.number(),
  partial: z.boolean(),
});
export type SeriesPoint = z.infer<typeof seriesPointSchema>;

export const activityResponseSchema = z.object({
  metric: activityMetricSchema,
  granularity: granularitySchema,
  timezone: z.string(),
  series: z.array(seriesPointSchema),
  previous_series: z.array(seriesPointSchema).nullable(),
  data_updated_at: dateTimeSchema.nullable(),
});
export type ActivityResponse = z.infer<typeof activityResponseSchema>;

export const distributionQuerySchema = periodQuerySchema.extend({
  by: z.enum(['hour_of_day', 'day_of_week', 'heatmap']),
  metric: z.enum(['active_users', 'lessons_completed']).default('active_users'),
});

export const distributionResponseSchema = z.object({
  by: z.enum(['hour_of_day', 'day_of_week', 'heatmap']),
  metric: z.enum(['active_users', 'lessons_completed']),
  timezone: z.string(),
  values: z.union([z.array(z.number()), z.array(z.array(z.number()))]),
});
export type DistributionResponse = z.infer<typeof distributionResponseSchema>;

export const flowQuerySchema = periodQuerySchema.extend({
  granularity: granularitySchema.default('day'),
});
export const flowResponseSchema = z.object({
  granularity: granularitySchema,
  timezone: z.string(),
  series: z.array(
    z.object({
      start: z.string(),
      new: z.number(),
      churned: z.number(),
      returned: z.number(),
      net: z.number(),
      partial: z.boolean(),
    }),
  ),
});
export type FlowResponse = z.infer<typeof flowResponseSchema>;

export const ACQUISITION_SOURCES = ['organic', 'referral', 'organic_inactive_link'] as const;
export const acquisitionSourceSchema = z.enum(ACQUISITION_SOURCES);

export const sourcesReportResponseSchema = z.object({
  total_new: z.number(),
  by_source: z.array(z.object({ source: acquisitionSourceSchema, users: z.number() })),
  top_links: z.array(
    z.object({ referral_link_id: z.number().int(), name: z.string(), users: z.number() }),
  ),
});
export type SourcesReportResponse = z.infer<typeof sourcesReportResponseSchema>;

export const RETENTION_DAYS = [1, 7, 14, 30, 60, 90] as const;
export const retentionQuerySchema = periodQuerySchema.extend({
  cohort: z.enum(['week', 'month']).default('week'),
  mode: z.enum(['classic', 'rolling']).default('classic'),
  source: acquisitionSourceSchema.optional(),
  referral_link_id: z.coerce.number().int().positive().optional(),
});
export const retentionCellSchema = z.object({
  day: z.number().int(),
  value_pct: z.number().nullable(),
  users: z.number().int().nullable(),
  reason: z.literal('day_not_reached').optional(),
});
export const retentionResponseSchema = z.object({
  cohort: z.enum(['week', 'month']),
  mode: z.enum(['classic', 'rolling']),
  timezone: z.string(),
  days: z.array(z.number().int()),
  rows: z.array(
    z.object({
      cohort_start: dateSchema,
      size: z.number().int(),
      cells: z.array(retentionCellSchema),
    }),
  ),
});
export type RetentionResponse = z.infer<typeof retentionResponseSchema>;

// --- Реферальные ссылки (ADM-03, AN-07) ----------------------------------------------------------

export const REFERRAL_CHANNELS = ['telegram_channel', 'blogger', 'ads', 'other'] as const;
export const referralChannelSchema = z.enum(REFERRAL_CHANNELS);
export const REFERRAL_STATUSES = ['active', 'paused', 'archived'] as const;
export const referralStatusSchema = z.enum(REFERRAL_STATUSES);
export type ReferralStatus = z.infer<typeof referralStatusSchema>;
export const REFERRAL_CODE_PATTERN = /^[A-Za-z0-9_-]{8,12}$/;

export const createReferralLinkRequestSchema = z.strictObject({
  name: z.string().trim().min(1).max(100),
  channel: referralChannelSchema,
  code: z.string().optional(),
  comment: z.string().max(500).nullable().optional(),
  expires_at: dateTimeSchema.nullable().optional(),
});
export type CreateReferralLinkRequest = z.infer<typeof createReferralLinkRequestSchema>;

export const patchReferralLinkRequestSchema = z
  .strictObject({
    name: z.string().trim().min(1).max(100),
    comment: z.string().max(500).nullable(),
    expires_at: dateTimeSchema.nullable(),
    status: referralStatusSchema,
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'Нет полей для изменения' });

export const referralStatsSchema = z.object({
  opens: z.number().int(),
  unique_users: z.number().int(),
  new_users: z.number().int(),
  activated: z.number().int(),
  retention_d7: z.number().nullable(),
});

export const referralLinkSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  channel: referralChannelSchema,
  code: z.string(),
  url: z.string(),
  status: referralStatusSchema,
  comment: z.string().nullable(),
  expires_at: dateTimeSchema.nullable(),
  created_by: z.number().int().nullable(),
  created_at: dateTimeSchema,
  stats: referralStatsSchema,
});
export type ReferralLink = z.infer<typeof referralLinkSchema>;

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

export const referralLinksQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(100).optional(),
  status: referralStatusSchema.optional(),
  channel: referralChannelSchema.optional(),
  include_archived: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  sort: z.enum(REFERRAL_SORT_FIELDS).default('created_at'),
  order: z.enum(['asc', 'desc']).default('desc'),
});

export const referralLinkStatsResponseSchema = z.object({
  referral_link_id: z.number().int(),
  period: z.object({ from: dateSchema, to: dateSchema }),
  timezone: z.string(),
  metrics: z.object({
    opens: z.number().int(),
    unique_users: z.number().int(),
    new_users: z.number().int(),
    new_users_inactive_link: z.number().int(),
    onboarded: z.number().int(),
    activated: z.number().int(),
    retention_d7: z.number().nullable(),
  }),
  funnel: z.array(
    z.object({
      step: z.enum(['opens', 'new_users', 'onboarded', 'activated', 'retained_d7']),
      count: z.number().int(),
      conversion_from_prev: z.number().nullable(),
    }),
  ),
  daily_series: z.array(z.object({ date: dateSchema, opens: z.number(), new_users: z.number() })),
});
export type ReferralLinkStatsResponse = z.infer<typeof referralLinkStatsResponseSchema>;

// --- Настройки и журнал (ADM-06) -----------------------------------------------------------------

export const xpRulesSchema = z.strictObject({
  new_word_correct: z.number().int().min(0).max(1000),
  review_correct: z.number().int().min(0).max(1000),
  grammar_correct: z.number().int().min(0).max(1000),
  lesson_bonus: z.number().int().min(0).max(1000),
  daily_cap: z.number().int().min(100).max(10000),
  min_answer_ms: z.number().int().min(100).max(2000),
});
export type XpRules = z.infer<typeof xpRulesSchema>;

export const fsrsSettingsSchema = z
  .strictObject({
    request_retention: z.number().min(0.8).max(0.97),
    fast_ms: z.number().int().min(500).max(30000),
    slow_ms: z.number().int().min(1000).max(120000),
  })
  .refine((v) => v.fast_ms < v.slow_ms, {
    message: 'fast_ms должен быть меньше slow_ms',
    path: ['fast_ms'],
  });
export type FsrsSettings = z.infer<typeof fsrsSettingsSchema>;

export const settingsSchema = z.strictObject({
  churn_threshold_days: z.number().int().min(7).max(90),
  report_timezone: z.string(),
  xp_rules: xpRulesSchema,
  fsrs: fsrsSettingsSchema,
  features: z.strictObject({ reminders: z.boolean() }),
});
export type Settings = z.infer<typeof settingsSchema>;

export const settingsResponseSchema = settingsSchema.extend({
  recompute: z.object({ churn: z.enum(['queued']) }).optional(),
});

export const patchSettingsRequestSchema = z
  .strictObject({
    churn_threshold_days: z.number().int().min(7).max(90),
    report_timezone: z.string(),
    xp_rules: xpRulesSchema.partial(),
    fsrs: z
      .strictObject({
        request_retention: z.number().min(0.8).max(0.97),
        fast_ms: z.number().int().min(500).max(30000),
        slow_ms: z.number().int().min(1000).max(120000),
      })
      .partial(),
    features: z.strictObject({ reminders: z.boolean() }).partial(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'Нет полей для изменения' });
export type PatchSettingsRequest = z.infer<typeof patchSettingsRequestSchema>;

export const auditLogQuerySchema = paginationQuerySchema.extend({
  from: dateSchema.optional(),
  to: dateSchema.optional(),
  action: z.string().max(64).optional(),
  admin_id: z.coerce.number().int().positive().optional(),
});

export const auditLogEntrySchema = z.object({
  id: z.number().int(),
  admin_user_id: z.number().int().nullable(),
  admin_nickname: z.string().nullable(),
  action: z.string(),
  target_type: z.string().nullable(),
  target_id: z.string().nullable(),
  payload: z.unknown(),
  created_at: dateTimeSchema,
});

// --- Импорт контента (ADM-05) --------------------------------------------------------------------

export const importResultSchema = z.object({
  import_id: z.number().int(),
  type: z.enum(['topics', 'words', 'grammar', 'placement']),
  dry_run: z.boolean(),
  status: z.enum(['validated', 'applied', 'failed']),
  counts: z.object({
    created: z.number().int(),
    updated: z.number().int(),
    unchanged: z.number().int(),
    errors: z.number().int(),
  }),
  errors: z.array(
    z.object({ row: z.number().int(), field: z.string(), code: z.string(), message: z.string() }),
  ),
  audio_jobs: z.number().int(),
});
export type ImportResult = z.infer<typeof importResultSchema>;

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
export type ExportReport = (typeof EXPORT_REPORTS)[number];
