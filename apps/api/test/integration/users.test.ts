import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  API,
  type TestContext,
  bearer,
  createTestContext,
  initData,
  login,
  onboardedUser,
} from './helpers';

describe('auth, onboarding, profile', () => {
  let ctx: TestContext;
  beforeAll(async () => {
    ctx = await createTestContext();
  });
  afterAll(async () => {
    await ctx.close();
  });

  it('GET /health отвечает 200 и не требует токена', async () => {
    const res = await ctx.http.get(`${API}/health`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'ok', db: 'ok', redis: 'ok' });
    expect(res.headers['x-request-id']).toBeTruthy();
  });

  it('POST /auth создаёт пользователя, повторный вход — тот же пользователь', async () => {
    const first = await login(ctx, 1001);
    expect(first.body.is_new).toBe(true);
    expect(first.body.onboarding_required).toBe(true);
    expect(first.body.user).toMatchObject({ level: 'A1', streak: { current: 0, best: 0 } });
    expect(first.body.user).not.toHaveProperty('telegram_id');
    const second = await login(ctx, 1001);
    expect(second.body.is_new).toBe(false);
    expect(second.userId).toBe(first.userId);
    const { rows } = await ctx.pool.query(
      "SELECT count(*)::int AS n FROM events WHERE name = 'user_registered'",
    );
    expect(rows[0].n).toBe(1);
  });

  it('POST /auth: неверная подпись → 401 INIT_DATA_INVALID, просроченная → 401 INIT_DATA_EXPIRED', async () => {
    const forged = initData(1002).replace(/hash=[0-9a-f]+/, `hash=${'0'.repeat(64)}`);
    const bad = await ctx.http
      .post(`${API}/auth`)
      .set('Authorization', `tma ${forged}`)
      .send({ app_session_id: crypto.randomUUID() });
    expect(bad.status).toBe(401);
    expect(bad.body.error.code).toBe('INIT_DATA_INVALID');
    const old = initData(1002, {}, Math.floor(Date.now() / 1000) - 2 * 86400);
    const expired = await ctx.http
      .post(`${API}/auth`)
      .set('Authorization', `tma ${old}`)
      .send({ app_session_id: crypto.randomUUID() });
    expect(expired.status).toBe(401);
    expect(expired.body.error.code).toBe('INIT_DATA_EXPIRED');
    const noHeader = await ctx.http
      .post(`${API}/auth`)
      .send({ app_session_id: crypto.randomUUID() });
    expect(noHeader.status).toBe(401);
  });

  it('защищённые маршруты без токена → 401, с мусорным токеном → 401', async () => {
    expect((await ctx.http.get(`${API}/me`)).status).toBe(401);
    const res = await ctx.http.get(`${API}/me`).set(bearer('garbage'));
    expect(res.status).toBe(401);
    expect(res.body.error).toMatchObject({ code: 'UNAUTHORIZED' });
  });

  it('валидация: неизвестное поле → 400, значение вне диапазона → 422', async () => {
    const u = await login(ctx, 1003);
    const extra = await ctx.http.patch(`${API}/me`).set(bearer(u.token)).send({ unknown: 1 });
    expect(extra.status).toBe(400);
    expect(extra.body.error.code).toBe('VALIDATION_ERROR');
    const range = await ctx.http
      .patch(`${API}/me`)
      .set(bearer(u.token))
      .send({ daily_goal_min: 7 });
    expect(range.status).toBe(422);
    const badJson = await ctx.http
      .patch(`${API}/me`)
      .set(bearer(u.token))
      .set('Content-Type', 'application/json')
      .send('{"broken":');
    expect(badJson.status).toBe(400);
    expect(badJson.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('онбординг: стартовый тест определяет уровень, повтор → 409', async () => {
    const u = await login(ctx, 1004);
    const test = await ctx.http.get(`${API}/onboarding/placement-test`).set(bearer(u.token));
    expect(test.status).toBe(200);
    expect(test.body.questions).toHaveLength(10);
    expect(JSON.stringify(test.body)).not.toMatch(/"answers"/);
    const ids: number[] = test.body.questions.map((q: { question_id: number }) => q.question_id);
    const { rows } = await ctx.pool.query<{ id: number; a: string[] }>(
      'SELECT id, answers AS a FROM exercises WHERE id = ANY($1)',
      [ids],
    );
    const answers = rows.map((r) => ({ question_id: r.id, answer: r.a[0] as string }));
    const done = await ctx.http
      .post(`${API}/me/onboarding`)
      .set(bearer(u.token))
      .send({
        skipped: false,
        goal: 'work',
        daily_goal_min: 15,
        placement: { test_id: test.body.test_id, answers },
      });
    expect(done.status).toBe(200);
    expect(done.body.placement_result).toMatchObject({ correct: 10, total: 10 });
    expect(done.body.user.level).toBe('B1');
    const again = await ctx.http
      .post(`${API}/me/onboarding`)
      .set(bearer(u.token))
      .send({ skipped: true });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('ONBOARDING_ALREADY_COMPLETED');
  });

  it('онбординг: подделанный test_id отклоняется', async () => {
    const u = await login(ctx, 1005);
    const res = await ctx.http
      .post(`${API}/me/onboarding`)
      .set(bearer(u.token))
      .send({
        skipped: false,
        goal: 'work',
        daily_goal_min: 5,
        placement: { test_id: 'pt_x.y', answers: [] },
      });
    expect([400, 422]).toContain(res.status);
  });

  it('PATCH /me: ник проверяется на формат, мат и занятость без учёта регистра', async () => {
    const a = await onboardedUser(ctx, 1006);
    const b = await onboardedUser(ctx, 1007);
    const ok = await ctx.http
      .patch(`${API}/me`)
      .set(bearer(a.token))
      .send({ nickname: 'FastFox42' });
    expect(ok.status).toBe(200);
    expect(ok.body.nickname).toBe('FastFox42');
    const taken = await ctx.http
      .patch(`${API}/me`)
      .set(bearer(b.token))
      .send({ nickname: 'fastfox42' });
    expect(taken.status).toBe(409);
    expect(taken.body.error.code).toBe('NICKNAME_TAKEN');
    const invalid = await ctx.http.patch(`${API}/me`).set(bearer(b.token)).send({ nickname: 'ab' });
    expect(invalid.status).toBe(422);
    expect(invalid.body.error.code).toBe('NICKNAME_INVALID');
    const rude = await ctx.http
      .patch(`${API}/me`)
      .set(bearer(b.token))
      .send({ nickname: 'Fu_ck_er' });
    expect(rude.status).toBe(422);
    expect(rude.body.error.code).toBe('NICKNAME_PROFANITY');
  });

  it('DELETE /me без подтверждения → ошибка, с подтверждением → 204 и токен больше не действует', async () => {
    const u = await onboardedUser(ctx, 1008);
    const noConfirm = await ctx.http.delete(`${API}/me`).set(bearer(u.token)).send({});
    expect(noConfirm.status).toBeGreaterThanOrEqual(400);
    const res = await ctx.http.delete(`${API}/me`).set(bearer(u.token)).send({ confirm: true });
    expect(res.status).toBe(204);
    expect((await ctx.http.get(`${API}/me`).set(bearer(u.token))).status).toBe(401);
    const { rows } = await ctx.pool.query(
      'SELECT telegram_id, deleted_at FROM users WHERE id = $1',
      [u.userId],
    );
    expect(rows[0].telegram_id).toBeNull();
    expect(rows[0].deleted_at).not.toBeNull();
    // События сохраняются по внутреннему ID (ТЗ 10.1, BE-17).
    const kept = await ctx.pool.query<{ n: number }>(
      'SELECT COUNT(*)::int AS n FROM events WHERE user_id = $1',
      [u.userId],
    );
    expect(kept.rows[0]?.n).toBeGreaterThan(0);
    const deleted = await ctx.pool.query<{ user_id: number | null; props: { user_hash?: string } }>(
      "SELECT user_id, props FROM events WHERE name = 'account_deleted' ORDER BY id DESC LIMIT 1",
    );
    expect(deleted.rows[0]?.user_id).toBeNull();
    expect(deleted.rows[0]?.props.user_hash).toMatch(/^[0-9a-f]{32}$/);
    // Повторный вход создаёт нового пользователя.
    const again = await login(ctx, 1008);
    expect(again.body.is_new).toBe(true);
    expect(again.userId).not.toBe(u.userId);
  });

  it('GET /openapi.json содержит все маршруты приложения', async () => {
    const res = await ctx.http.get(`${API}/openapi.json`);
    expect(res.status).toBe(200);
    const documented = new Set<string>();
    for (const [path, ops] of Object.entries(
      res.body.paths as Record<string, Record<string, unknown>>,
    )) {
      for (const method of Object.keys(ops)) documented.add(`${method.toUpperCase()} ${path}`);
    }
    const router =
      ctx.app.getHttpAdapter().getInstance()._router ??
      ctx.app.getHttpAdapter().getInstance().router;
    const actual: string[] = [];
    for (const layer of router.stack as {
      route?: { path: string; methods: Record<string, boolean> };
    }[]) {
      if (!layer.route) continue;
      for (const m of Object.keys(layer.route.methods)) {
        actual.push(`${m.toUpperCase()} ${layer.route.path.replace(/:(\w+)/g, '{$1}')}`);
      }
    }
    const missing = actual.filter((r) => !r.endsWith('/openapi.json') && !documented.has(r));
    expect(missing).toEqual([]);
    expect(actual.length).toBeGreaterThan(30);
  });
});
