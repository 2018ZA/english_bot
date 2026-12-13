import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AppConfig } from '../../src/config/config';
import { Metrics } from '../../src/infra/metrics';
import { aggregateHourly, closeIdleSessions } from '../../src/worker/aggregates';
import { TtsProcessor, audioKey } from '../../src/worker/tts';
import { API, TEST_ENV, type TestContext, createTestContext, login } from './helpers';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('бот, сессии приложения, озвучка', () => {
  let ctx: TestContext;
  beforeAll(async () => {
    ctx = await createTestContext();
  });
  afterAll(async () => {
    await ctx.close();
  });

  const chatMember = (updateId: number, tgId: number, status: 'kicked' | 'member') => ({
    update_id: updateId,
    my_chat_member: {
      chat: { id: tgId, type: 'private', first_name: 'T' },
      from: { id: tgId, is_bot: false, first_name: 'T' },
      date: Math.floor(Date.now() / 1000),
      old_chat_member: {
        user: { id: 1, is_bot: true, first_name: 'bot' },
        status: status === 'kicked' ? 'member' : 'kicked',
      },
      new_chat_member: {
        user: { id: 1, is_bot: true, first_name: 'bot' },
        status,
        ...(status === 'kicked' ? { until_date: 0 } : {}),
      },
    },
  });

  it('webhook: неверный секрет → 401, блокировка бота отмечается, дубль update_id игнорируется', async () => {
    const u = await login(ctx, 4001);
    const bad = await ctx.http
      .post(`${API}/telegram/webhook`)
      .set('X-Telegram-Bot-Api-Secret-Token', 'wrong-secret-0000')
      .send(chatMember(1, 4001, 'kicked'));
    expect(bad.status).toBe(401);

    const ok = await ctx.http
      .post(`${API}/telegram/webhook`)
      .set('X-Telegram-Bot-Api-Secret-Token', TEST_ENV.TELEGRAM_WEBHOOK_SECRET)
      .send(chatMember(10, 4001, 'kicked'));
    expect(ok.status).toBe(200);
    await sleep(200);
    const { rows } = await ctx.pool.query(
      'SELECT bot_blocked, lifecycle_state FROM users WHERE id = $1',
      [u.userId],
    );
    expect(rows[0]).toEqual({ bot_blocked: true, lifecycle_state: 'active' });

    // Тот же update_id повторно не обрабатывается: разблокировка с этим id не применяется.
    await ctx.http
      .post(`${API}/telegram/webhook`)
      .set('X-Telegram-Bot-Api-Secret-Token', TEST_ENV.TELEGRAM_WEBHOOK_SECRET)
      .send(chatMember(10, 4001, 'member'));
    await sleep(200);
    const again = await ctx.pool.query('SELECT bot_blocked FROM users WHERE id = $1', [u.userId]);
    expect(again.rows[0].bot_blocked).toBe(true);
    const lifecycle = await ctx.pool.query(
      "SELECT count(*)::int AS n FROM user_lifecycle_events WHERE user_id = $1 AND type = 'bot_blocked'",
      [u.userId],
    );
    expect(lifecycle.rows[0].n).toBe(1);
  });

  it('сессия с паузой больше 30 минут закрывается, длительность — по heartbeat', async () => {
    const u = await login(ctx, 4002);
    const t0 = Date.now() - 3 * 3600_000;
    // Три heartbeat за 1.5 минуты, затем тишина.
    for (let i = 0; i < 3; i++) {
      await ctx.pool.query(
        `INSERT INTO events (user_id, name, app_session_id, occurred_at, source) VALUES ($1, 'session_heartbeat', $2, $3, 'client')`,
        [u.userId, u.appSessionId, new Date(t0 + i * 30_000)],
      );
    }
    await ctx.pool.query(
      'UPDATE app_sessions SET started_at = $2, last_event_at = $3 WHERE app_session_id = $1',
      [u.appSessionId, new Date(t0), new Date(t0 + 60_000)],
    );
    expect(await closeIdleSessions(ctx.pool, new Date())).toBeGreaterThanOrEqual(1);
    const { rows } = await ctx.pool.query(
      'SELECT duration_s, foreground_seconds, ended_at FROM app_sessions WHERE app_session_id = $1',
      [u.appSessionId],
    );
    expect(rows[0].duration_s).toBe(90);
    expect(rows[0].ended_at).not.toBeNull();

    await aggregateHourly(ctx.pool, new Date(t0 - 3600_000), new Date());
    const hourly = await ctx.pool.query(
      'SELECT SUM(foreground_seconds)::int AS s FROM user_activity_hourly WHERE user_id = $1',
      [u.userId],
    );
    expect(hourly.rows[0].s).toBe(90);
  });

  it('озвучка: синтез → загрузка → URL в БД; повтор не синтезирует; учёт в отчёте импорта', async () => {
    const { rows } = await ctx.pool.query<{ id: number; text_en: string }>(
      'SELECT id, text_en FROM words ORDER BY id LIMIT 1',
    );
    const word = rows[0] as { id: number; text_en: string };
    const imp = await ctx.pool.query<{ id: number }>(
      `INSERT INTO content_imports (type, file_name, dry_run, status, counts, audio_status, audio_pending)
       VALUES ('words', 'w.json', false, 'applied', '{}', 'audio_pending', 2) RETURNING id`,
    );
    const importId = imp.rows[0]?.id as number;
    let calls = 0;
    const uploaded: string[] = [];
    const config = {
      TTS_VOICE_WORD: 'en-US-Neural2-F',
      TTS_VOICE_EXAMPLE: 'en-US-Neural2-D',
    } as AppConfig;
    const processor = new TtsProcessor(
      ctx.pool,
      config,
      new Metrics(false),
      { synthesize: async () => ((calls += 1), Buffer.from('mp3')) },
      { put: async (key) => (uploaded.push(key), `https://cdn.example.test/${key}`) },
    );
    const job = { kind: 'word' as const, id: word.id, text: word.text_en, importId };
    expect(await processor.process(job)).toBe('done');
    await processor.settle(job, null);
    expect(await processor.process(job)).toBe('skipped');
    expect(calls).toBe(1);
    expect(uploaded[0]).toBe(audioKey(word.text_en, 'en-US-Neural2-F'));
    const after = await ctx.pool.query('SELECT audio_url FROM words WHERE id = $1', [word.id]);
    expect(after.rows[0].audio_url).toBe(`https://cdn.example.test/${uploaded[0]}`);

    await processor.settle({ kind: 'example', id: 1, text: 'x', importId }, 'TTS 500');
    const report = await ctx.pool.query(
      'SELECT audio_status, audio_pending, audio_failed FROM content_imports WHERE id = $1',
      [importId],
    );
    expect(report.rows[0]).toEqual({
      audio_status: 'audio_done',
      audio_pending: 0,
      audio_failed: [{ kind: 'example', id: 1, error: 'TTS 500' }],
    });
  });
});
