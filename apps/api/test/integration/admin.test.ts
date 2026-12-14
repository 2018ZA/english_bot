import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DB, type Db } from '../../src/infra/database';
import { LOGGER, type Logger } from '../../src/infra/logger';
import { Metrics } from '../../src/infra/metrics';
import { LeaderboardService } from '../../src/modules/leaderboard/leaderboard.service';
import { SettingsService } from '../../src/modules/settings/settings.service';
import { localDate } from '../../src/domain/time';
import { JobRunner } from '../../src/worker/jobs';
import { syncLifecycle } from '../../src/worker/lifecycle';
import {
  API,
  type TestContext,
  bearer,
  correctAnswer,
  createTestContext,
  login,
  onboardedUser,
} from './helpers';
import { adminToken } from './helpers';

const CONTENT = path.resolve(__dirname, '../../../../content');

describe('админка, отчёты и фоновые задачи', () => {
  let ctx: TestContext;
  let admin: string;
  let runner: JobRunner;

  beforeAll(async () => {
    ctx = await createTestContext();
    admin = await adminToken(ctx);
    runner = new JobRunner(
      ctx.pool,
      ctx.app.get<Db>(DB),
      ctx.app.get(SettingsService),
      ctx.app.get(LeaderboardService),
      new Metrics(false),
      ctx.app.get<Logger>(LOGGER),
    );
  });
  afterAll(async () => {
    await ctx.close();
  });

  it('вход в админку: не-админ получает 403 и попадает в журнал', async () => {
    const { signLoginWidget } = await import('../../src/domain/login-widget');
    const fields = signLoginWidget(
      { id: 555, auth_date: Math.floor(Date.now() / 1000) },
      process.env.BOT_TOKEN as string,
    );
    const denied = await ctx.http.post(`${API}/admin/auth/telegram-login`).send(fields);
    expect(denied.status).toBe(403);
    const forged = await ctx.http
      .post(`${API}/admin/auth/telegram-login`)
      .send({ ...fields, id: 900001 });
    expect(forged.status).toBe(401);
    const log = await ctx.http.get(`${API}/admin/audit-log?action=login_denied`).set(bearer(admin));
    expect(log.status).toBe(200);
    expect(log.body.items.length).toBe(1);
    expect(JSON.stringify(log.body)).not.toContain('555');
  });

  it('пользователь без роли admin получает 403 на маршрутах админки', async () => {
    const u = await onboardedUser(ctx, 3001);
    const res = await ctx.http.get(`${API}/admin/settings`).set(bearer(u.token));
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('настройки: изменение пишется в журнал, смена порога ставит пересчёт оттока', async () => {
    const before = await ctx.http.get(`${API}/admin/settings`).set(bearer(admin));
    expect(before.body.churn_threshold_days).toBe(14);
    const res = await ctx.http
      .patch(`${API}/admin/settings`)
      .set(bearer(admin))
      .send({ churn_threshold_days: 21 });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ churn_threshold_days: 21, recompute: { churn: 'queued' } });
    const xp = await ctx.http
      .patch(`${API}/admin/settings`)
      .set(bearer(admin))
      .send({ xp_rules: { lesson_bonus: 25 } });
    expect(xp.body.xp_rules.lesson_bonus).toBe(25);
    expect(xp.body.xp_rules.daily_cap).toBe(2000);
    expect(xp.body.recompute).toBeUndefined();
    const fsrs = await ctx.http
      .patch(`${API}/admin/settings`)
      .set(bearer(admin))
      .send({ fsrs: { fast_ms: 20000, slow_ms: 10000 } });
    expect(fsrs.status).toBe(422);
    const tz = await ctx.http
      .patch(`${API}/admin/settings`)
      .set(bearer(admin))
      .send({ report_timezone: 'Mars/Base' });
    expect(tz.status).toBe(422);
    const halfHour = await ctx.http
      .patch(`${API}/admin/settings`)
      .set(bearer(admin))
      .send({ report_timezone: 'Asia/Kolkata' });
    expect(halfHour.status).toBe(422);
    const log = await ctx.http
      .get(`${API}/admin/audit-log?action=settings_updated`)
      .set(bearer(admin));
    expect(log.body.items).toHaveLength(2);
    expect(log.body.items[1].payload).toEqual({
      before: { churn_threshold_days: 14 },
      after: { churn_threshold_days: 21 },
    });
    await ctx.http
      .patch(`${API}/admin/settings`)
      .set(bearer(admin))
      .send({ churn_threshold_days: 14 });
  });

  let linkId = 0;
  let linkCode = '';
  it('реферальные ссылки: создание, атрибуция, статусы, QR', async () => {
    const created = await ctx.http
      .post(`${API}/admin/referral-links`)
      .set(bearer(admin))
      .send({ name: 'Канал про английский', channel: 'telegram_channel' });
    expect(created.status).toBe(201);
    linkId = created.body.id;
    linkCode = created.body.code;
    expect(created.body.url).toContain(`startapp=ref_${linkCode}`);

    const dup = await ctx.http
      .post(`${API}/admin/referral-links`)
      .set(bearer(admin))
      .send({ name: 'Дубль', channel: 'ads', code: linkCode });
    expect(dup.status).toBe(409);

    const u = await login(ctx, 3101, { start_param: `ref_${linkCode}` });
    expect(u.body.is_new).toBe(true);
    const { rows } = await ctx.pool.query(
      'SELECT acquisition_source, referral_link_id FROM users WHERE id = $1',
      [u.userId],
    );
    expect(rows[0]).toEqual({ acquisition_source: 'referral', referral_link_id: linkId });

    const paused = await ctx.http
      .patch(`${API}/admin/referral-links/${linkId}`)
      .set(bearer(admin))
      .send({ status: 'paused' });
    expect(paused.status).toBe(200);
    const late = await login(ctx, 3102, { start_param: `ref_${linkCode}` });
    const late2 = await ctx.pool.query('SELECT acquisition_source FROM users WHERE id = $1', [
      late.userId,
    ]);
    expect(late2.rows[0].acquisition_source).toBe('organic_inactive_link');
    await ctx.http
      .patch(`${API}/admin/referral-links/${linkId}`)
      .set(bearer(admin))
      .send({ status: 'active' });

    const list = await ctx.http
      .get(`${API}/admin/referral-links?sort=new_users&order=desc`)
      .set(bearer(admin));
    expect(list.status).toBe(200);
    expect(list.body.items[0].stats.new_users).toBe(1);

    const qr = await ctx.http
      .get(`${API}/admin/referral-links/${linkId}/qr.png`)
      .set(bearer(admin));
    expect(qr.status).toBe(200);
    expect(qr.headers['content-type']).toBe('image/png');
    expect((qr.body as Buffer).subarray(1, 4).toString()).toBe('PNG');

    const today = localDate(new Date(), 'Europe/Moscow');
    const stats = await ctx.http
      .get(`${API}/admin/referral-links/${linkId}/stats?from=${today}&to=${today}`)
      .set(bearer(admin));
    expect(stats.status).toBe(200);
    expect(stats.body.metrics.new_users).toBe(1);

    const archived = await ctx.http
      .patch(`${API}/admin/referral-links/${linkId}`)
      .set(bearer(admin))
      .send({ status: 'archived' });
    expect(archived.status).toBe(200);
    const locked = await ctx.http
      .patch(`${API}/admin/referral-links/${linkId}`)
      .set(bearer(admin))
      .send({ name: 'x' });
    expect(locked.body.error.code).toBe('REFERRAL_LINK_ARCHIVED');
  });

  it('импорт контента: dry run по умолчанию, ошибки построчно, применение и повтор без изменений', async () => {
    const words = (
      JSON.parse(await readFile(path.join(CONTENT, 'words/words.json'), 'utf8')) as {
        items: Record<string, unknown>[];
      }
    ).items;
    const changed = words.slice(0, 3).map((w, i) => (i === 0 ? { ...w, ipa: '/tɛst/' } : w));
    const file = Buffer.from(JSON.stringify({ type: 'words', items: changed }));
    const dry = await ctx.http
      .post(`${API}/admin/content/import`)
      .set(bearer(admin))
      .field('type', 'words')
      .attach('file', file, 'words.json');
    expect(dry.status).toBe(200);
    expect(dry.body).toMatchObject({
      dry_run: true,
      status: 'validated',
      counts: { updated: 1, unchanged: 2, created: 0 },
    });
    const { rows: still } = await ctx.pool.query('SELECT ipa FROM words WHERE key = $1', [
      words[0]?.key,
    ]);
    expect(still[0].ipa).not.toBe('/tɛst/');

    const apply = await ctx.http
      .post(`${API}/admin/content/import`)
      .set(bearer(admin))
      .field('type', 'words')
      .field('dry_run', 'false')
      .attach('file', file, 'words.json');
    expect(apply.body).toMatchObject({ status: 'applied', counts: { updated: 1 } });
    // Три слова и их примеры без аудио ставятся в очередь озвучки.
    const { rows: missing } = await ctx.pool.query(
      `SELECT (SELECT count(*) FROM words WHERE key = ANY($1) AND audio_url IS NULL)
            + (SELECT count(*) FROM word_examples e JOIN words w ON w.id = e.word_id WHERE w.key = ANY($1) AND e.audio_url IS NULL) AS n`,
      [changed.map((w) => w.key)],
    );
    expect(apply.body.audio_jobs).toBe(Number(missing[0].n));
    const { rows: imp } = await ctx.pool.query(
      'SELECT audio_status, audio_pending FROM content_imports WHERE id = $1',
      [apply.body.import_id],
    );
    expect(imp[0]).toEqual({ audio_status: 'audio_pending', audio_pending: apply.body.audio_jobs });
    const repeat = await ctx.http
      .post(`${API}/admin/content/import`)
      .set(bearer(admin))
      .field('type', 'words')
      .field('dry_run', 'false')
      .attach('file', file, 'words.json');
    expect(repeat.body.counts).toMatchObject({ unchanged: 3, updated: 0 });

    const broken = [{ ...words[0], level: 'C9', source: undefined }];
    const bad = await ctx.http
      .post(`${API}/admin/content/import`)
      .set(bearer(admin))
      .field('type', 'words')
      .attach('file', Buffer.from(JSON.stringify({ type: 'words', items: broken })), 'words.json');
    expect(bad.body.status).toBe('failed');
    expect(bad.body.errors.length).toBeGreaterThan(0);
    expect(bad.body.errors[0]).toHaveProperty('row', 1);

    const noType = await ctx.http
      .post(`${API}/admin/content/import`)
      .set(bearer(admin))
      .attach('file', file, 'words.json');
    expect(noType.status).toBe(400);
    const binary = await ctx.http
      .post(`${API}/admin/content/import`)
      .set(bearer(admin))
      .field('type', 'words')
      .attach('file', Buffer.from([0xff, 0xfe, 0x00]), 'words.json');
    expect(binary.status).toBe(422);
    const log = await ctx.http
      .get(`${API}/admin/audit-log?action=content_import`)
      .set(bearer(admin));
    expect(log.body.total).toBe(4);
  });

  it('агрегаты и отчёты: урок попадает в DAU и уроки, отчёт совпадает с сырыми событиями (AN-09)', async () => {
    const u = await onboardedUser(ctx, 3201);
    const topics = await ctx.http.get(`${API}/topics?level=A1`).set(bearer(u.token));
    const start = await ctx.http
      .post(`${API}/sessions`)
      .set(bearer(u.token))
      .send({ kind: 'words', topic_id: topics.body.items[0].id, count: 5 });
    for (const item of start.body.items) {
      await ctx.http
        .post(`${API}/sessions/${start.body.attempt_id}/answers`)
        .set(bearer(u.token))
        .send({
          item_id: item.item_id,
          answer: await correctAnswer(ctx.pool, item.item_id),
          time_ms: 3000,
        });
    }
    await ctx.http.post(`${API}/sessions/${start.body.attempt_id}/finish`).set(bearer(u.token));

    await runner.run('aggregate_hourly', {});
    await runner.run('aggregate_hourly', {}); // идемпотентность
    const today = localDate(new Date(), 'Europe/Moscow');
    const overview = await ctx.http
      .get(`${API}/admin/overview?from=${today}&to=${today}`)
      .set(bearer(admin));
    expect(overview.status).toBe(200);
    expect(overview.body.metrics.lessons_completed.value).toBe(1);
    expect(overview.body.metrics.dau_avg.value).toBe(1);
    expect(overview.body.data_updated_at).not.toBeNull();

    // Сверка с сырыми событиями: уникальные пользователи с учебными событиями за день.
    const raw = await ctx.pool.query(
      `SELECT COUNT(DISTINCT user_id)::int AS n FROM events
       WHERE name IN ('answer_submitted', 'lesson_completed') AND (occurred_at AT TIME ZONE 'Europe/Moscow')::date = $1`,
      [today],
    );
    expect(overview.body.metrics.dau_avg.value).toBe(raw.rows[0].n);

    const activity = await ctx.http
      .get(
        `${API}/admin/activity?from=${today}&to=${today}&granularity=hour&metric=lessons_completed`,
      )
      .set(bearer(admin));
    expect(activity.status).toBe(200);
    expect(activity.body.series).toHaveLength(24);
    expect(activity.body.series.reduce((s: number, p: { value: number }) => s + p.value, 0)).toBe(
      1,
    );

    for (const q of [
      `activity/distribution?from=${today}&to=${today}&by=heatmap`,
      `users/flow?from=${today}&to=${today}`,
      `users/sources?from=${today}&to=${today}`,
      `retention?from=${today}&to=${today}`,
    ]) {
      const res = await ctx.http.get(`${API}/admin/${q}`).set(bearer(admin));
      expect(res.status, q).toBe(200);
    }
    const tooLong = await ctx.http
      .get(`${API}/admin/overview?from=2020-01-01&to=${today}`)
      .set(bearer(admin));
    expect(tooLong.status).toBe(422);
    const reversed = await ctx.http
      .get(`${API}/admin/overview?from=${today}&to=2020-01-01`)
      .set(bearer(admin));
    expect(reversed.status).toBe(422);
  });

  it('экспорт CSV: BOM, «;», имя файла, запись в журнал', async () => {
    const today = localDate(new Date(), 'Europe/Moscow');
    const res = await ctx.http
      .get(`${API}/admin/export/overview.csv?from=${today}&to=${today}`)
      .set(bearer(admin))
      .buffer(true)
      .parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on('data', (c: Buffer) => chunks.push(c));
        r.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toBe(
      `attachment; filename="overview_${today}_${today}.csv"`,
    );
    const text = (res.body as Buffer).toString('utf8');
    expect(text.charCodeAt(0)).toBe(0xfeff);
    expect(text.slice(1).split('\r\n')[0]).toBe('metric;value;previous;change_pct');
    for (const report of [
      'activity',
      'activity-distribution',
      'users-flow',
      'users-sources',
      'retention',
      'referral-links',
    ]) {
      const r = await ctx.http
        .get(
          `${API}/admin/export/${report}.csv?from=${today}&to=${today}${report === 'activity-distribution' ? '&by=hour_of_day' : ''}`,
        )
        .set(bearer(admin));
      expect(r.status, report).toBe(200);
    }
    const unknown = await ctx.http.get(`${API}/admin/export/secret.csv`).set(bearer(admin));
    expect(unknown.status).toBe(404);
    const log = await ctx.http.get(`${API}/admin/audit-log?action=export`).set(bearer(admin));
    expect(log.body.total).toBe(7);
  });

  it('отток: churned через N дней без активности, returned при возврате, повтор без дублей, пересчёт порога', async () => {
    const { rows } = await ctx.pool.query<{ id: number }>(
      `INSERT INTO users (telegram_id, nickname, avatar_seed, first_seen_at) VALUES (777001, 'ChurnTest', 'abcdef', '2026-11-01T09:00:00Z') RETURNING id`,
    );
    const id = rows[0]?.id as number;
    await ctx.pool.query(
      `INSERT INTO user_lifecycle_events (user_id, type, date) VALUES ($1, 'registered', '2026-11-01')`,
      [id],
    );
    await ctx.pool.query(
      `INSERT INTO user_activity_hourly (user_id, hour_utc, events_count, learning_events) VALUES
       ($1, '2026-12-01T09:00:00Z', 5, 5), ($1, '2026-12-20T09:00:00Z', 3, 3)`,
      [id],
    );
    const sync = (threshold: number, today: string, single = false) =>
      syncLifecycle(ctx.pool, {
        thresholdDays: threshold,
        timezone: 'Europe/Moscow',
        today,
        singleTransaction: single,
      });
    const events = async () =>
      (
        await ctx.pool.query<{ type: string; date: string }>(
          `SELECT type, date::text AS date FROM user_lifecycle_events WHERE user_id = $1 AND type IN ('churned','returned') ORDER BY date, type`,
          [id],
        )
      ).rows;

    await sync(14, '2026-12-16');
    expect(await events()).toEqual([
      { type: 'churned', date: '2026-11-15' },
      { type: 'returned', date: '2026-12-01' },
      { type: 'churned', date: '2026-12-15' },
    ]);
    const state = await ctx.pool.query('SELECT lifecycle_state FROM users WHERE id = $1', [id]);
    expect(state.rows[0].lifecycle_state).toBe('churned');

    await sync(14, '2026-12-16');
    expect(await events()).toHaveLength(3);

    await sync(14, '2026-12-21');
    expect((await events()).at(-1)).toEqual({ type: 'returned', date: '2026-12-20' });

    await sync(21, '2026-12-21', true);
    expect(await events()).toEqual([
      { type: 'churned', date: '2026-11-22' },
      { type: 'returned', date: '2026-12-01' },
    ]);
    const after = await ctx.pool.query('SELECT lifecycle_state FROM users WHERE id = $1', [id]);
    expect(after.rows[0].lifecycle_state).toBe('active');
  });

  it('фоновые задачи рейтинга и обслуживания выполняются без ошибок', async () => {
    for (const job of [
      'leaderboard_top',
      'leaderboard_reconcile',
      'events_partitions',
      'expire_attempts',
      'aggregate_nightly',
      'churn_nightly',
    ] as const) {
      await expect(runner.run(job, {})).resolves.toBeDefined();
    }
    const snap = await runner.run(
      'leaderboard_snapshot',
      { period: 'week' },
      new Date(Date.now() + 7 * 86400_000),
    );
    expect(snap).toMatchObject({ period: 'week' });
  });
});
