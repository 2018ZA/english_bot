import type {
  ActivityMetric,
  Granularity,
  OverviewResponse,
  ReferralLinkStatsResponse,
  RetentionResponse,
} from '@english-bot/api-contract';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { Pool } from 'pg';
import { MAX_DAYS, periodDays } from '../../domain/analytics';
import { localDate } from '../../domain/time';
import type { AnalyticsService } from './analytics.service';

/**
 * Сверка отчётов с контрольными SQL-запросами (AN-09).
 *
 * Контрольные запросы лежат в `docs/analytics/reconciliation/*.sql` и считают метрики по сырым
 * `events` и `users`, независимо от агрегатов. Сверка вызывает методы отчётов, разворачивает ответы
 * в плоские ключи (`overview.wau`, `activity.active_users.day.2025-10-05`…) и сравнивает их с
 * результатами SQL. Допуск: 0 для счётчиков, 0,1 п. п. для долей, единица округления для средних.
 */

/** Раскладка репозитория повторяется в образе api, поэтому путь один и тот же. */
export const RECONCILIATION_DIR = path.resolve(
  __dirname,
  '../../../../../docs/analytics/reconciliation',
);

export const CHECK_GROUPS = [
  'overview',
  'activity',
  'distribution',
  'flow',
  'sources',
  'retention',
  'referral_links',
] as const;
export type CheckGroup = (typeof CHECK_GROUPS)[number];

export type Value = number | null;

export interface CheckResult {
  check: string;
  period: { from: string; to: string };
  api_value: Value;
  sql_value: Value;
  tolerance: number;
  status: 'passed' | 'failed';
}

export interface ReconcileOptions {
  from: string;
  to: string;
  /** Пояс и порог оттока для контрольных запросов; по умолчанию — из настроек отчётов. */
  timezone: string;
  churnThresholdDays: number;
  now?: Date;
  groups?: readonly CheckGroup[];
  dir?: string;
}

const ACTIVITY_METRICS: readonly ActivityMetric[] = [
  'active_users',
  'lessons_completed',
  'sessions',
  'avg_time_per_user_s',
];
const FLOW_GRANULARITIES = ['day', 'week', 'month', 'year'] as const;

/** Допустимое расхождение для ключа сверки (AN-09). */
export function toleranceFor(check: string): number {
  if (/\.(churn_rate|retention_d7)$/.test(check)) return 0.001; // доля: 0,1 п. п.
  if (check.endsWith('.pct')) return 0.1; // проценты: 0,1 п. п.
  if (check === 'overview.dau_avg') return 0.1; // среднее с округлением до 0,1
  if (check.startsWith('distribution.')) return 0.01; // средние с округлением до 0,01
  if (check.includes('avg_time_per_user_s')) return 1; // секунды с округлением до целых
  return 0;
}

/** Сравнение значений с допуском; отсутствующий ключ — 0 (или null, если с другой стороны null). */
export function compare(
  api: ReadonlyMap<string, Value>,
  sql: ReadonlyMap<string, Value>,
  period: { from: string; to: string },
): CheckResult[] {
  const keys = [...new Set([...api.keys(), ...sql.keys()])].sort();
  return keys.map((check) => {
    const a = api.has(check) ? (api.get(check) as Value) : sql.get(check) === null ? null : 0;
    const s = sql.has(check) ? (sql.get(check) as Value) : a === null ? null : 0;
    const tolerance = toleranceFor(check);
    const ok =
      a === null || s === null ? a === s : Math.abs(a - s) <= tolerance + Number.EPSILON * 16;
    return {
      check,
      period,
      api_value: a,
      sql_value: s,
      tolerance,
      status: ok ? 'passed' : 'failed',
    };
  });
}

/** Прогон сверки за период: все группы или выбранные. */
export async function reconcile(
  pool: Pool,
  analytics: AnalyticsService,
  opts: ReconcileOptions,
): Promise<CheckResult[]> {
  const now = opts.now ?? new Date();
  const groups = opts.groups ?? CHECK_GROUPS;
  const period = { from: opts.from, to: opts.to };
  const params = [
    opts.from,
    opts.to,
    opts.timezone,
    localDate(now, opts.timezone),
    opts.churnThresholdDays,
  ];
  const results: CheckResult[] = [];
  for (const group of groups) {
    const sqlText = await readFile(
      path.join(opts.dir ?? RECONCILIATION_DIR, `${group}.sql`),
      'utf8',
    );
    const { rows } = await pool.query<{ check: string; value: string | number | null }>(
      sqlText,
      params,
    );
    const api = await apiValues(pool, analytics, group, period, now);
    const sql = new Map<string, Value>();
    for (const r of rows) {
      // Ключи групп, которые отчёт не считает для этого периода (часы для длинных периодов).
      if (!api.prefixes.some((p) => r.check.startsWith(p))) continue;
      sql.set(r.check, r.value === null ? null : Number(r.value));
    }
    results.push(...compare(api.values, sql, period));
  }
  return results;
}

interface ApiValues {
  values: Map<string, Value>;
  /** Префиксы ключей, которые отчёт посчитал: строки SQL вне них не сравниваются. */
  prefixes: string[];
}

async function apiValues(
  pool: Pool,
  analytics: AnalyticsService,
  group: CheckGroup,
  p: { from: string; to: string },
  now: Date,
): Promise<ApiValues> {
  const values = new Map<string, Value>();
  const prefixes: string[] = [];
  const days = periodDays(p.from, p.to);
  switch (group) {
    case 'overview': {
      prefixes.push('overview.');
      flattenOverview(await analytics.overview(p, { cache: false }), values);
      break;
    }
    case 'activity': {
      const grans: Granularity[] = ['hour', 'day', 'week', 'month', 'year'];
      for (const granularity of grans) {
        if (days > MAX_DAYS[granularity]) continue;
        const metrics: ActivityMetric[] =
          granularity === 'day'
            ? [...ACTIVITY_METRICS, 'wau_rolling', 'mau_rolling']
            : [...ACTIVITY_METRICS];
        for (const metric of metrics) {
          const prefix = `activity.${metric}.${granularity}.`;
          prefixes.push(prefix);
          const res = await analytics.activity({ ...p, metric, granularity, compare: false }, now);
          for (const point of res.series) values.set(prefix + point.start, point.value);
        }
      }
      break;
    }
    case 'distribution': {
      for (const metric of ['active_users', 'lessons_completed'] as const) {
        const base = `distribution.${metric}.`;
        prefixes.push(base);
        const hours = await analytics.distribution({ ...p, by: 'hour_of_day', metric });
        (hours.values as number[]).forEach((v, h) => values.set(`${base}hour_of_day.${h}`, v));
        const dow = await analytics.distribution({ ...p, by: 'day_of_week', metric });
        (dow.values as number[]).forEach((v, i) => values.set(`${base}day_of_week.${i + 1}`, v));
        const heat = await analytics.distribution({ ...p, by: 'heatmap', metric });
        (heat.values as number[][]).forEach((row, i) =>
          row.forEach((v, h) => values.set(`${base}heatmap.${i + 1}.${h}`, v)),
        );
      }
      break;
    }
    case 'flow': {
      for (const granularity of FLOW_GRANULARITIES) {
        if (days > MAX_DAYS[granularity]) continue;
        prefixes.push(`flow.${granularity}.`);
        const res = await analytics.flow({ ...p, granularity }, now);
        for (const s of res.series) {
          for (const k of ['new', 'churned', 'returned', 'net'] as const) {
            values.set(`flow.${granularity}.${k}.${s.start}`, s[k]);
          }
        }
      }
      break;
    }
    case 'sources': {
      prefixes.push('sources.');
      const res = await analytics.sources(p);
      values.set('sources.total_new', res.total_new);
      for (const s of res.by_source) values.set(`sources.by_source.${s.source}`, s.users);
      for (const l of res.top_links) values.set(`sources.top_links.${l.referral_link_id}`, l.users);
      break;
    }
    case 'retention': {
      if (days > MAX_DAYS.month) break;
      for (const cohort of ['week', 'month'] as const) {
        for (const mode of ['classic', 'rolling'] as const) {
          const prefix = `retention.${cohort}.${mode}.`;
          prefixes.push(prefix);
          flattenRetention(await analytics.retention({ ...p, cohort, mode }, now), prefix, values);
        }
      }
      break;
    }
    case 'referral_links': {
      const { rows } = await pool.query<{ id: string }>(
        'SELECT id FROM referral_links ORDER BY id',
      );
      for (const { id } of rows) {
        const prefix = `link.${id}.`;
        prefixes.push(prefix);
        flattenLink(await analytics.linkStats(Number(id), p, now), prefix, values);
      }
      break;
    }
  }
  return { values, prefixes };
}

function flattenOverview(res: OverviewResponse, out: Map<string, Value>): void {
  for (const [k, m] of Object.entries(res.metrics)) out.set(`overview.${k}`, m.value);
  for (const d of res.dau_series) out.set(`overview.dau_series.${d.date}`, d.value);
  for (const f of res.flow_series) {
    for (const k of ['new', 'churned', 'returned'] as const) {
      out.set(`overview.flow_series.${k}.${f.date}`, f[k]);
    }
  }
}

function flattenRetention(res: RetentionResponse, prefix: string, out: Map<string, Value>): void {
  for (const row of res.rows) {
    out.set(`${prefix}${row.cohort_start}.size`, row.size);
    for (const cell of row.cells) {
      out.set(`${prefix}${row.cohort_start}.d${cell.day}.users`, cell.users);
      out.set(`${prefix}${row.cohort_start}.d${cell.day}.pct`, cell.value_pct);
    }
  }
}

function flattenLink(
  res: ReferralLinkStatsResponse,
  prefix: string,
  out: Map<string, Value>,
): void {
  for (const [k, v] of Object.entries(res.metrics)) out.set(prefix + k, v);
  const retained = res.funnel.find((f) => f.step === 'retained_d7');
  out.set(`${prefix}retained_d7`, retained?.count ?? 0);
  for (const d of res.daily_series) {
    out.set(`${prefix}daily.opens.${d.date}`, d.opens);
    out.set(`${prefix}daily.new_users.${d.date}`, d.new_users);
  }
}
