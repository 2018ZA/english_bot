import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DB, type Db } from '../../src/infra/database';
import { LOGGER, type Logger } from '../../src/infra/logger';
import { Metrics } from '../../src/infra/metrics';
import { AnalyticsService } from '../../src/modules/admin/analytics.service';
import { type CheckResult, reconcile } from '../../src/modules/admin/reconciliation';
import { LeaderboardService } from '../../src/modules/leaderboard/leaderboard.service';
import { SettingsService } from '../../src/modules/settings/settings.service';
import { aggregateHourly, closeIdleSessions } from '../../src/worker/aggregates';
import { JobRunner } from '../../src/worker/jobs';
import { SEED_NOW, SEED_TZ, seedAnalytics } from './analytics-seed';
import { type TestContext, createTestContext } from './helpers';

/**
 * Сверка отчётов AN-04…AN-07 с контрольными SQL (AN-09): seed → агрегаты и отток → отчёты → SQL.
 */
describe('сверка аналитики с контрольными SQL (AN-09)', () => {
  let ctx: TestContext;
  let analytics: AnalyticsService;
  let settings: SettingsService;
  let threshold: number;
  let runner: JobRunner;

  const PERIODS = [
    { from: '2025-10-01', to: '2025-10-31' }, // месяц с часами и стыком месяцев
    { from: '2025-10-13', to: '2025-10-19' }, // неделя с активностью в 23:59 и 00:01
    { from: '2025-11-01', to: '2025-11-30' },
    { from: '2025-10-01', to: '2026-01-31' }, // весь набор: недели, месяцы, годы
  ];

  const failures = (results: CheckResult[]) => results.filter((r) => r.status === 'failed');

  beforeAll(async () => {
    ctx = await createTestContext();
    analytics = ctx.app.get(AnalyticsService);
    settings = ctx.app.get(SettingsService);
    threshold = (await settings.get()).churn_threshold_days;
    const summary = await seedAnalytics(ctx.pool);
    expect(summary.users).toBeGreaterThan(120);

    // Ночные задачи: почасовые агрегаты за весь набор, закрытие сессий, отток.
    await aggregateHourly(
      ctx.pool,
      new Date('2025-09-30T00:00:00Z'),
      new Date('2026-02-02T00:00:00Z'),
    );
    await closeIdleSessions(ctx.pool, SEED_NOW);
    runner = new JobRunner(
      ctx.pool,
      ctx.app.get<Db>(DB),
      settings,
      ctx.app.get(LeaderboardService),
      new Metrics(false),
      ctx.app.get<Logger>(LOGGER),
      analytics,
    );
    await runner.run('churn_nightly', {}, SEED_NOW);
  });
  afterAll(async () => {
    await ctx?.close();
  });

  it.each(PERIODS)('отчёты совпадают с SQL за $from…$to', async (period) => {
    const results = await reconcile(ctx.pool, analytics, {
      ...period,
      timezone: SEED_TZ,
      churnThresholdDays: threshold,
      now: SEED_NOW,
    });
    expect(results.length).toBeGreaterThan(100);
    expect(failures(results)).toEqual([]);
  });

  it('seed покрывает ключевые случаи: отток, возврат, удаление, неактивная ссылка, блокировки', async () => {
    const results = await reconcile(ctx.pool, analytics, {
      from: '2025-10-01',
      to: '2026-01-31',
      timezone: SEED_TZ,
      churnThresholdDays: threshold,
      now: SEED_NOW,
      groups: ['overview', 'referral_links', 'retention'],
    });
    const value = (check: string) => results.find((r) => r.check === check)?.sql_value ?? 0;
    expect(value('overview.churned_users')).toBeGreaterThan(5);
    expect(value('overview.returned_users')).toBeGreaterThan(3);
    expect(value('overview.bot_blocked_users')).toBeGreaterThan(2);
    expect(
      results.some(
        (r) => /^link\.\d+\.new_users_inactive_link$/.test(r.check) && (r.sql_value ?? 0) >= 2,
      ),
    ).toBe(true);
    expect(results.some((r) => /\.d90\.pct$/.test(r.check) && r.sql_value === null)).toBe(true);
    // Активность 23:59 и 00:01 по Москве попадает в разные дни.
    const night = await reconcile(ctx.pool, analytics, {
      from: '2025-10-15',
      to: '2025-10-16',
      timezone: SEED_TZ,
      churnThresholdDays: threshold,
      now: SEED_NOW,
      groups: ['activity'],
    });
    const hour = (h: string) => night.find((r) => r.check === `activity.active_users.hour.${h}`);
    expect(hour('2025-10-15T23:00')?.api_value).toBeGreaterThanOrEqual(1);
    expect(hour('2025-10-16T00:00')?.api_value).toBeGreaterThanOrEqual(1);
  });

  it('задача analytics_reconcile сохраняет итог в job_state, без даты — 28 дней до позавчера', async () => {
    const res = await runner.run(
      'analytics_reconcile',
      { from: '2025-10-01', to: '2025-10-31' },
      SEED_NOW,
    );
    expect(res).toMatchObject({ from: '2025-10-01', to: '2025-10-31', failed: 0 });
    expect(res.checks).toBeGreaterThan(1000);
    const { rows } = await ctx.pool.query(
      "SELECT details FROM job_state WHERE name = 'analytics_reconcile'",
    );
    expect(rows[0].details).toMatchObject({ failed: 0, sample: [] });

    const auto = await runner.run('analytics_reconcile', {}, SEED_NOW);
    expect(auto).toMatchObject({ from: '2026-02-14', to: '2026-03-13', failed: 0 });
  });

  it('сверка ловит ошибку перевода часового пояса', async () => {
    // Отчёты считаются по Москве, а контрольные запросы — как если бы агрегаты потеряли пояс.
    const results = await reconcile(ctx.pool, analytics, {
      from: '2025-10-13',
      to: '2025-10-19',
      timezone: 'UTC',
      churnThresholdDays: threshold,
      now: SEED_NOW,
      groups: ['overview', 'activity'],
    });
    const failed = failures(results).map((r) => r.check);
    expect(failed).toContain('overview.dau_series.2025-10-16');
    expect(failed).toContain('activity.active_users.hour.2025-10-16T00:00');
  });

  it('с поясом отчёта, где есть переход на зимнее время, отчёты активности совпадают с SQL', async () => {
    // Почасовые агрегаты в UTC переводятся в пояс при запросе: смена пояса не требует пересчёта.
    const db = ctx.app.get<Db>(DB);
    await settings.patch(db, { report_timezone: 'Europe/Berlin' });
    await settings.invalidate();
    try {
      expect(await analytics.timezone()).toBe('Europe/Berlin');
      const results = await reconcile(ctx.pool, analytics, {
        from: '2025-10-01',
        to: '2025-11-30',
        timezone: 'Europe/Berlin',
        churnThresholdDays: threshold,
        now: SEED_NOW,
        groups: ['activity', 'distribution'],
      });
      expect(failures(results)).toEqual([]);
    } finally {
      await settings.patch(db, { report_timezone: SEED_TZ });
      await settings.invalidate();
    }
  });
});
