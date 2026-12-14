import { Inject, Injectable } from '@nestjs/common';
import {
  type ActivityMetric,
  type ActivityResponse,
  type DistributionResponse,
  type FlowResponse,
  type Granularity,
  type OverviewResponse,
  type ReferralLinkStatsResponse,
  type RetentionResponse,
  type SourcesReportResponse,
  ACQUISITION_SOURCES,
  RETENTION_DAYS,
} from '@english-bot/api-contract';
import { DateTime } from 'luxon';
import type { Pool } from 'pg';
import { Errors } from '../../common/app-error';
import {
  type Interval,
  MAX_DAYS,
  buildIntervals,
  changePct,
  cohortStart,
  periodDays,
  previousPeriod,
  retentionCells,
} from '../../domain/analytics';
import { addDays, dateRange, localDate, startOfLocalDay, toIso } from '../../domain/time';
import { DB_POOL } from '../../infra/database';
import { REDIS, type Redis } from '../../infra/redis';
import { SettingsService } from '../settings/settings.service';

/** Максимальная длина периода отчётов «Дашборд» (AN-04). */
export const MAX_REPORT_DAYS = 366;
const OVERVIEW_CACHE_S = 300;
const LEARNING = 'h.learning_events > 0';

interface Period {
  from: string;
  to: string;
}

/**
 * Отчёты админки (AN-04…AN-07). Активный пользователь — совершивший учебное действие
 * (ответ на задание или завершение урока; ТЗ, глоссарий): считается по user_activity_hourly.
 * Часы хранятся в UTC, перевод в пояс отчёта — при запросе (AN-02).
 */
@Injectable()
export class AnalyticsService {
  constructor(
    @Inject(DB_POOL) private readonly pool: Pool,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly settings: SettingsService,
  ) {}

  async timezone(): Promise<string> {
    return (await this.settings.get()).report_timezone;
  }

  /** Проверка периода: from ≤ to и длина не больше лимита (422 VALIDATION_ERROR). */
  validatePeriod(p: Period, maxDays = MAX_REPORT_DAYS, field = 'to'): void {
    if (p.from > p.to)
      throw Errors.validation([{ field: 'from', issue: 'from должен быть не позже to' }], 422);
    if (periodDays(p.from, p.to) > maxDays) {
      throw Errors.validation([{ field, issue: `Период не длиннее ${maxDays} дней` }], 422);
    }
  }

  private range(p: Period, tz: string): [Date, Date] {
    return [startOfLocalDay(p.from, tz), startOfLocalDay(addDays(p.to, 1), tz)];
  }

  private async dataUpdatedAt(): Promise<string | null> {
    const { rows } = await this.pool.query<{ at: Date }>(
      "SELECT last_success_at AS at FROM job_state WHERE name = 'aggregate_hourly'",
    );
    return rows[0] ? toIso(rows[0].at) : null;
  }

  // --- AN-04: Дашборд -------------------------------------------------------------------------

  /** `cache: false` — посчитать заново, минуя кеш (сверка AN-09). */
  async overview(p: Period, opts: { cache?: boolean } = {}): Promise<OverviewResponse> {
    this.validatePeriod(p);
    const tz = await this.timezone();
    const cacheKey = `report:overview:${tz}:${p.from}:${p.to}`;
    const cached = opts.cache === false ? null : await this.redis.get(cacheKey);
    if (cached) return JSON.parse(cached) as OverviewResponse;

    const prev = previousPeriod(p.from, p.to);
    const [cur, old] = await Promise.all([
      this.overviewMetrics(p, tz),
      this.overviewMetrics(prev, tz),
    ]);
    const metrics = Object.fromEntries(
      Object.entries(cur).map(([k, v]) => {
        const previous = old[k as keyof typeof old];
        return [k, { value: v, previous, change_pct: changePct(v, previous) }];
      }),
    ) as OverviewResponse['metrics'];

    const [dau, flow] = await Promise.all([this.dailyActive(p, tz), this.lifecycleByDate(p)]);
    const result: OverviewResponse = {
      period: p,
      previous_period: prev,
      timezone: tz,
      metrics,
      dau_series: dateRange(p.from, p.to).map((date) => ({ date, value: dau.get(date) ?? 0 })),
      flow_series: dateRange(p.from, p.to).map((date) => ({
        date,
        new: flow.get(`${date}:registered`) ?? 0,
        churned: flow.get(`${date}:churned`) ?? 0,
        returned: flow.get(`${date}:returned`) ?? 0,
      })),
      data_updated_at: await this.dataUpdatedAt(),
    };
    await this.redis.set(cacheKey, JSON.stringify(result), 'EX', OVERVIEW_CACHE_S);
    return result;
  }

  private async overviewMetrics(p: Period, tz: string) {
    const [start, end] = this.range(p, tz);
    const days = periodDays(p.from, p.to);
    const dau = await this.dailyActive(p, tz);
    const dauSum = [...dau.values()].reduce((a, b) => a + b, 0);

    const uniques = async (from: string, to: string) => {
      const [s, e] = this.range({ from, to }, tz);
      const { rows } = await this.pool.query<{ n: number }>(
        `SELECT COUNT(DISTINCT h.user_id)::int AS n FROM user_activity_hourly h
         WHERE ${LEARNING} AND h.hour_utc >= $1 AND h.hour_utc < $2`,
        [s, e],
      );
      return rows[0]?.n ?? 0;
    };
    const lifecycle = async (type: string) => {
      const { rows } = await this.pool.query<{ n: number }>(
        'SELECT COUNT(*)::int AS n FROM user_lifecycle_events WHERE type = $1 AND date BETWEEN $2 AND $3',
        [type, p.from, p.to],
      );
      return rows[0]?.n ?? 0;
    };
    // Активная база на начало дня from: зарегистрированы раньше, не удалены и последнее
    // событие жизненного цикла до from — не churned.
    const base = await this.pool.query<{ n: number }>(
      `SELECT COUNT(*)::int AS n FROM (
         SELECT DISTINCT ON (user_id) user_id, type FROM user_lifecycle_events
         WHERE type IN ('registered', 'churned', 'returned', 'deleted') AND date < $1
         ORDER BY user_id, date DESC, CASE type WHEN 'deleted' THEN 0 WHEN 'churned' THEN 1 WHEN 'returned' THEN 2 ELSE 3 END
       ) last WHERE type IN ('registered', 'returned')`,
      [p.from],
    );
    const sessions = await this.pool.query<{ seconds: number }>(
      'SELECT COALESCE(SUM(duration_s), 0)::int AS seconds FROM app_sessions WHERE started_at >= $1 AND started_at < $2',
      [start, end],
    );
    const lessons = await this.pool.query<{ n: number }>(
      'SELECT COALESCE(SUM(lessons_completed), 0)::int AS n FROM user_activity_hourly WHERE hour_utc >= $1 AND hour_utc < $2',
      [start, end],
    );
    const total = await this.pool.query<{ n: number }>(
      'SELECT COUNT(*)::int AS n FROM users WHERE first_seen_at < $1 AND (deleted_at IS NULL OR deleted_at >= $1)',
      [end],
    );
    const activeInPeriod = await uniques(p.from, p.to);
    const churned = await lifecycle('churned');
    const baseCount = base.rows[0]?.n ?? 0;
    return {
      dau_avg: Math.round((dauSum / days) * 10) / 10,
      wau: await uniques(addDays(p.to, -6), p.to),
      mau: await uniques(addDays(p.to, -29), p.to),
      new_users: await lifecycle('registered'),
      churned_users: churned,
      returned_users: await lifecycle('returned'),
      churn_rate: baseCount > 0 ? Math.round((churned / baseCount) * 10000) / 10000 : null,
      lessons_completed: lessons.rows[0]?.n ?? 0,
      avg_time_per_user_s:
        activeInPeriod > 0 ? Math.round((sessions.rows[0]?.seconds ?? 0) / activeInPeriod) : null,
      bot_blocked_users: await lifecycle('bot_blocked'),
      total_users: total.rows[0]?.n ?? 0,
    };
  }

  /** Уникальные активные по локальным дням отчёта. */
  private async dailyActive(p: Period, tz: string): Promise<Map<string, number>> {
    const [start, end] = this.range(p, tz);
    const { rows } = await this.pool.query<{ d: string; n: number }>(
      `SELECT (h.hour_utc AT TIME ZONE $3)::date::text AS d, COUNT(DISTINCT h.user_id)::int AS n
       FROM user_activity_hourly h WHERE ${LEARNING} AND h.hour_utc >= $1 AND h.hour_utc < $2 GROUP BY 1`,
      [start, end, tz],
    );
    return new Map(rows.map((r) => [r.d, r.n]));
  }

  private async lifecycleByDate(p: Period): Promise<Map<string, number>> {
    const { rows } = await this.pool.query<{ d: string; type: string; n: number }>(
      `SELECT date::text AS d, type, COUNT(*)::int AS n FROM user_lifecycle_events
       WHERE date BETWEEN $1 AND $2 AND type IN ('registered', 'churned', 'returned') GROUP BY 1, 2`,
      [p.from, p.to],
    );
    return new Map(rows.map((r) => [`${r.d}:${r.type}`, r.n]));
  }

  // --- AN-05: Активность ----------------------------------------------------------------------

  validateActivity(p: Period, metric: ActivityMetric, granularity: Granularity): void {
    this.validatePeriod(p, MAX_DAYS[granularity], 'granularity');
    if ((metric === 'wau_rolling' || metric === 'mau_rolling') && granularity !== 'day') {
      throw Errors.validation(
        [{ field: 'metric', issue: `${metric} доступна только при granularity=day` }],
        422,
      );
    }
  }

  async activity(
    p: Period & { metric: ActivityMetric; granularity: Granularity; compare: boolean },
    now = new Date(),
  ): Promise<ActivityResponse> {
    this.validateActivity(p, p.metric, p.granularity);
    const tz = await this.timezone();
    const series = await this.series(p, p.metric, p.granularity, tz, now);
    const previous = p.compare
      ? await this.series(previousPeriod(p.from, p.to), p.metric, p.granularity, tz, now)
      : null;
    return {
      metric: p.metric,
      granularity: p.granularity,
      timezone: tz,
      series,
      previous_series: previous,
      data_updated_at: await this.dataUpdatedAt(),
    };
  }

  private async series(
    p: Period,
    metric: ActivityMetric,
    granularity: Granularity,
    tz: string,
    now: Date,
  ) {
    const intervals = buildIntervals(p.from, p.to, granularity, tz, now);
    const values = await this.intervalValues(intervals, metric, tz);
    return intervals.map((i, idx) => ({
      start: i.start,
      value: values[idx] ?? 0,
      partial: i.partial,
    }));
  }

  /** Значения метрики по всем интервалам одним запросом. */
  private async intervalValues(
    intervals: Interval[],
    metric: ActivityMetric,
    tz: string,
  ): Promise<number[]> {
    if (intervals.length === 0) return [];
    const starts = intervals.map((i) => i.startUtc);
    const ends = intervals.map((i) => i.endUtc);
    const params: unknown[] = [starts, ends];
    const grid = 'unnest($1::timestamptz[], $2::timestamptz[]) WITH ORDINALITY AS i(s, e, idx)';
    let query: string;
    switch (metric) {
      case 'active_users':
        query = `SELECT i.idx, COUNT(DISTINCT h.user_id)::int AS v FROM ${grid}
                 LEFT JOIN user_activity_hourly h ON h.hour_utc >= i.s AND h.hour_utc < i.e AND ${LEARNING}
                 GROUP BY i.idx`;
        break;
      case 'wau_rolling':
      case 'mau_rolling': {
        // Окно — N локальных суток: при переходе на летнее время это не N × 24 часа.
        params.push(tz, metric === 'wau_rolling' ? 7 : 30);
        query = `SELECT i.idx, COUNT(DISTINCT h.user_id)::int AS v FROM ${grid}
                 LEFT JOIN user_activity_hourly h
                   ON h.hour_utc >= ((i.e AT TIME ZONE $3) - make_interval(days => $4::int)) AT TIME ZONE $3
                  AND h.hour_utc < i.e AND ${LEARNING}
                 GROUP BY i.idx`;
        break;
      }
      case 'lessons_completed':
        query = `SELECT i.idx, COALESCE(SUM(h.lessons_completed), 0)::int AS v FROM ${grid}
                 LEFT JOIN user_activity_hourly h ON h.hour_utc >= i.s AND h.hour_utc < i.e
                 GROUP BY i.idx`;
        break;
      case 'sessions':
        query = `SELECT i.idx, COUNT(a.app_session_id)::int AS v FROM ${grid}
                 LEFT JOIN app_sessions a ON a.started_at >= i.s AND a.started_at < i.e
                 GROUP BY i.idx`;
        break;
      case 'avg_time_per_user_s':
        query = `SELECT i.idx,
                   COALESCE(ROUND((SELECT COALESCE(SUM(a.duration_s), 0) FROM app_sessions a
                                   WHERE a.started_at >= i.s AND a.started_at < i.e)::numeric
                     / NULLIF((SELECT COUNT(DISTINCT h.user_id) FROM user_activity_hourly h
                               WHERE h.hour_utc >= i.s AND h.hour_utc < i.e AND ${LEARNING}), 0)), 0)::int AS v
                 FROM ${grid}`;
        break;
    }
    const { rows } = await this.pool.query<{ idx: string; v: number }>(query, params);
    const out = new Array<number>(intervals.length).fill(0);
    for (const r of rows) out[Number(r.idx) - 1] = Number(r.v);
    return out;
  }

  async distribution(
    p: Period & {
      by: 'hour_of_day' | 'day_of_week' | 'heatmap';
      metric: 'active_users' | 'lessons_completed';
    },
  ): Promise<DistributionResponse> {
    this.validatePeriod(p);
    const tz = await this.timezone();
    const [start, end] = this.range(p, tz);
    const value =
      p.metric === 'active_users'
        ? `COUNT(DISTINCT h.user_id) FILTER (WHERE ${LEARNING})`
        : 'COALESCE(SUM(h.lessons_completed), 0)';
    // Для active_users считаем уникальных в каждой ячейке «локальный день × час» и усредняем.
    const { rows } = await this.pool.query<{ d: string; dow: number; hr: number; v: number }>(
      `SELECT (h.hour_utc AT TIME ZONE $3)::date::text AS d,
              EXTRACT(ISODOW FROM h.hour_utc AT TIME ZONE $3)::int AS dow,
              EXTRACT(HOUR FROM h.hour_utc AT TIME ZONE $3)::int AS hr,
              ${value}::int AS v
       FROM user_activity_hourly h WHERE h.hour_utc >= $1 AND h.hour_utc < $2 GROUP BY 1, 2, 3`,
      [start, end, tz],
    );
    const days = dateRange(p.from, p.to);
    const weekdayCount = new Array<number>(8).fill(0);
    for (const d of days)
      weekdayCount[DateTime.fromISO(d).weekday] =
        (weekdayCount[DateTime.fromISO(d).weekday] ?? 0) + 1;
    const round = (v: number) => Math.round(v * 100) / 100;

    if (p.by === 'hour_of_day') {
      const sums = new Array<number>(24).fill(0);
      for (const r of rows) sums[r.hr] = (sums[r.hr] ?? 0) + r.v;
      return {
        by: p.by,
        metric: p.metric,
        timezone: tz,
        values: sums.map((s) => round(s / days.length)),
      };
    }
    if (p.by === 'day_of_week') {
      // День недели: уникальные за локальный день, среднее по числу таких дней в периоде.
      const perDay = await this.pool.query<{ dow: number; v: number }>(
        `SELECT EXTRACT(ISODOW FROM d)::int AS dow, SUM(v)::int AS v FROM (
           SELECT (h.hour_utc AT TIME ZONE $3)::date AS d, ${value} AS v
           FROM user_activity_hourly h WHERE h.hour_utc >= $1 AND h.hour_utc < $2 GROUP BY 1
         ) x GROUP BY 1`,
        [start, end, tz],
      );
      const sums = new Array<number>(7).fill(0);
      for (const r of perDay.rows) sums[r.dow - 1] = r.v;
      return {
        by: p.by,
        metric: p.metric,
        timezone: tz,
        values: sums.map((s, i) =>
          round(weekdayCount[i + 1] ? s / (weekdayCount[i + 1] as number) : 0),
        ),
      };
    }
    const matrix = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
    for (const r of rows) {
      const row = matrix[r.dow - 1] as number[];
      row[r.hr] = (row[r.hr] ?? 0) + r.v;
    }
    return {
      by: p.by,
      metric: p.metric,
      timezone: tz,
      values: matrix.map((row, i) =>
        row.map((s) => round(weekdayCount[i + 1] ? s / (weekdayCount[i + 1] as number) : 0)),
      ),
    };
  }

  // --- AN-06: Движение, источники, когорты ----------------------------------------------------

  async flow(p: Period & { granularity: Granularity }, now = new Date()): Promise<FlowResponse> {
    if (p.granularity === 'hour') {
      throw Errors.validation(
        [{ field: 'granularity', issue: 'hour недоступна для движения аудитории' }],
        422,
      );
    }
    this.validatePeriod(p, MAX_DAYS[p.granularity], 'granularity');
    const tz = await this.timezone();
    const byDate = await this.lifecycleByDate(p);
    const intervals = buildIntervals(p.from, p.to, p.granularity, tz, now);
    return {
      granularity: p.granularity,
      timezone: tz,
      series: intervals.map((i) => {
        const from = localDate(i.startUtc, tz);
        const to = addDays(localDate(i.endUtc, tz), -1);
        let n = 0;
        let c = 0;
        let r = 0;
        for (const d of dateRange(from, to)) {
          n += byDate.get(`${d}:registered`) ?? 0;
          c += byDate.get(`${d}:churned`) ?? 0;
          r += byDate.get(`${d}:returned`) ?? 0;
        }
        return {
          start: i.start,
          new: n,
          churned: c,
          returned: r,
          net: n + r - c,
          partial: i.partial,
        };
      }),
    };
  }

  async sources(p: Period): Promise<SourcesReportResponse> {
    this.validatePeriod(p);
    const { rows } = await this.pool.query<{
      source: (typeof ACQUISITION_SOURCES)[number];
      n: number;
    }>(
      `SELECT u.acquisition_source AS source, COUNT(*)::int AS n
       FROM user_lifecycle_events e JOIN users u ON u.id = e.user_id
       WHERE e.type = 'registered' AND e.date BETWEEN $1 AND $2 GROUP BY 1`,
      [p.from, p.to],
    );
    const top = await this.pool.query<{ referral_link_id: number; name: string; users: number }>(
      `SELECT l.id AS referral_link_id, l.name, COUNT(*)::int AS users
       FROM user_lifecycle_events e JOIN users u ON u.id = e.user_id JOIN referral_links l ON l.id = u.referral_link_id
       WHERE e.type = 'registered' AND e.date BETWEEN $1 AND $2 AND u.acquisition_source = 'referral'
       GROUP BY l.id, l.name ORDER BY users DESC, l.id LIMIT 10`,
      [p.from, p.to],
    );
    const by = new Map(rows.map((r) => [r.source, r.n]));
    return {
      total_new: rows.reduce((a, r) => a + r.n, 0),
      by_source: ACQUISITION_SOURCES.map((source) => ({ source, users: by.get(source) ?? 0 })),
      top_links: top.rows,
    };
  }

  async retention(
    p: Period & {
      cohort: 'week' | 'month';
      mode: 'classic' | 'rolling';
      source?: string;
      referral_link_id?: number;
    },
    now = new Date(),
  ): Promise<RetentionResponse> {
    this.validatePeriod(p, MAX_DAYS.month, 'from');
    const tz = await this.timezone();
    const members = await this.cohortMembers(tz, p.from, p.to, {
      source: p.source,
      linkId: p.referral_link_id,
    });
    const today = localDate(now, tz);
    const cohorts = new Map<string, typeof members>();
    for (const m of members) {
      const key = cohortStart(m.registeredDate, p.cohort);
      cohorts.set(key, [...(cohorts.get(key) ?? []), m]);
    }
    return {
      cohort: p.cohort,
      mode: p.mode,
      timezone: tz,
      days: [...RETENTION_DAYS],
      rows: [...cohorts.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([start, list]) => ({
          cohort_start: start,
          size: list.length,
          cells: retentionCells(list, RETENTION_DAYS, p.mode, today),
        })),
    };
  }

  /** Участники когорт с датами активности в поясе отчёта. */
  async cohortMembers(
    tz: string,
    from: string,
    to: string,
    filter: { source?: string; linkId?: number },
  ) {
    const params: unknown[] = [from, to, tz];
    let where = '';
    if (filter.source) {
      params.push(filter.source);
      where += ` AND u.acquisition_source = $${params.length}`;
    }
    if (filter.linkId) {
      params.push(filter.linkId);
      where += ` AND u.referral_link_id = $${params.length}`;
    }
    const { rows } = await this.pool.query<{
      id: number;
      reg: string;
      deleted: string | null;
      active: string[] | null;
    }>(
      `SELECT u.id, e.date::text AS reg,
              CASE WHEN u.deleted_at IS NULL THEN NULL ELSE (u.deleted_at AT TIME ZONE $3)::date::text END AS deleted,
              (SELECT array_agg(DISTINCT (h.hour_utc AT TIME ZONE $3)::date::text) FROM user_activity_hourly h
                WHERE h.user_id = u.id AND ${LEARNING}) AS active
       FROM user_lifecycle_events e JOIN users u ON u.id = e.user_id
       WHERE e.type = 'registered' AND e.date BETWEEN $1 AND $2 ${where}`,
      params,
    );
    return rows.map((r) => ({
      userId: r.id,
      registeredDate: r.reg,
      deletedDate: r.deleted,
      activeDates: new Set(r.active ?? []),
    }));
  }

  // --- AN-07: Статистика реферальной ссылки ---------------------------------------------------

  async linkStats(linkId: number, p: Period, now = new Date()): Promise<ReferralLinkStatsResponse> {
    this.validatePeriod(p);
    const tz = await this.timezone();
    const [start, end] = this.range(p, tz);
    const opens = await this.pool.query<{ d: string; opens: number; uniq: number }>(
      `SELECT (created_at AT TIME ZONE $4)::date::text AS d, COUNT(*)::int AS opens, COUNT(DISTINCT user_id)::int AS uniq
       FROM referral_events WHERE link_id = $1 AND type = 'open' AND created_at >= $2 AND created_at < $3 GROUP BY 1`,
      [linkId, start, end, tz],
    );
    const uniqueTotal = await this.pool.query<{ n: number }>(
      `SELECT COUNT(DISTINCT user_id)::int AS n FROM referral_events
       WHERE link_id = $1 AND type = 'open' AND created_at >= $2 AND created_at < $3`,
      [linkId, start, end],
    );
    const members = await this.cohortMembers(tz, p.from, p.to, { source: 'referral', linkId });
    const ids = members.map((m) => m.userId);
    const funnel = ids.length
      ? (
          await this.pool.query<{ onboarded: number; activated: number }>(
            `SELECT COUNT(*) FILTER (WHERE onboarding_completed_at IS NOT NULL)::int AS onboarded,
                    COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM lesson_attempts a WHERE a.user_id = u.id AND a.status = 'finished'))::int AS activated
             FROM users u WHERE u.id = ANY($1::bigint[])`,
            [ids],
          )
        ).rows[0]
      : { onboarded: 0, activated: 0 };
    const inactive = await this.pool.query<{ n: number }>(
      `SELECT COUNT(DISTINCT re.user_id)::int AS n FROM referral_events re JOIN users u ON u.id = re.user_id
       WHERE re.link_id = $1 AND re.type = 'open' AND re.is_new_user AND u.acquisition_source = 'organic_inactive_link'
         AND re.created_at >= $2 AND re.created_at < $3`,
      [linkId, start, end],
    );
    // Знаменатель D7 — только пользователи, у которых 7-й день уже прошёл (AN-07).
    const today = localDate(now, tz);
    const eligible = members.filter((m) => addDays(m.registeredDate, 7) < today);
    const retained = eligible.filter((m) => {
      const target = addDays(m.registeredDate, 7);
      return m.activeDates.has(target) && (m.deletedDate === null || target < m.deletedDate);
    }).length;
    const opensTotal = opens.rows.reduce((a, r) => a + r.opens, 0);
    const newUsers = members.length;
    const onboarded = funnel?.onboarded ?? 0;
    const activated = funnel?.activated ?? 0;
    const conv = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 1000 : null);
    const newByDate = new Map<string, number>();
    for (const m of members)
      newByDate.set(m.registeredDate, (newByDate.get(m.registeredDate) ?? 0) + 1);
    const opensByDate = new Map(opens.rows.map((r) => [r.d, r.opens]));
    return {
      referral_link_id: linkId,
      period: p,
      timezone: tz,
      metrics: {
        opens: opensTotal,
        unique_users: uniqueTotal.rows[0]?.n ?? 0,
        new_users: newUsers,
        new_users_inactive_link: inactive.rows[0]?.n ?? 0,
        onboarded,
        activated,
        retention_d7:
          eligible.length > 0 ? Math.round((retained / eligible.length) * 1000) / 1000 : null,
      },
      funnel: [
        { step: 'opens', count: opensTotal, conversion_from_prev: null },
        { step: 'new_users', count: newUsers, conversion_from_prev: conv(newUsers, opensTotal) },
        { step: 'onboarded', count: onboarded, conversion_from_prev: conv(onboarded, newUsers) },
        { step: 'activated', count: activated, conversion_from_prev: conv(activated, onboarded) },
        { step: 'retained_d7', count: retained, conversion_from_prev: conv(retained, activated) },
      ],
      daily_series: dateRange(p.from, p.to).map((date) => ({
        date,
        opens: opensByDate.get(date) ?? 0,
        new_users: newByDate.get(date) ?? 0,
      })),
    };
  }
}
