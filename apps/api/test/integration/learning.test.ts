import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  API,
  type LoggedIn,
  type TestContext,
  bearer,
  correctAnswer,
  createTestContext,
  onboardedUser,
} from './helpers';

interface Item {
  item_id: number;
  type: string;
  is_retry: boolean;
  block: number | null;
  payload: { options?: string[] };
}

describe('уроки, XP, серия, рейтинг', () => {
  let ctx: TestContext;
  let u: LoggedIn;
  beforeAll(async () => {
    ctx = await createTestContext();
    u = await onboardedUser(ctx, 2001, 'A1', 5);
  });
  afterAll(async () => {
    await ctx.close();
  });

  async function answerAll(attemptId: number, items: Item[], wrongFirst = false) {
    const queue = [...items];
    let wrongDone = !wrongFirst;
    const responses = [];
    while (queue.length > 0) {
      const item = queue.shift() as Item;
      const right = await correctAnswer(ctx.pool, item.item_id);
      const answer = wrongDone ? right : 'definitely wrong';
      wrongDone = true;
      const res = await ctx.http
        .post(`${API}/sessions/${attemptId}/answers`)
        .set(bearer(u.token))
        .send({ item_id: item.item_id, answer, time_ms: 4000 });
      expect(res.status).toBe(200);
      responses.push(res.body);
      if (res.body.retry_item) queue.push(res.body.retry_item);
    }
    return responses;
  }

  it('главный экран отдаёт план на день', async () => {
    const res = await ctx.http.get(`${API}/home`).set(bearer(u.token));
    expect(res.status).toBe(200);
    expect(res.body.daily_goal.minutes_target).toBe(5);
    expect(res.body.daily_plan.length).toBeGreaterThan(0);
    expect(res.body.daily_plan[0].step).toBe('words');
  });

  it('каталог тем: фильтр по уровню и поиск', async () => {
    const all = await ctx.http.get(`${API}/topics`).set(bearer(u.token));
    expect(all.status).toBe(200);
    expect(all.body.items.length).toBe(50);
    const a1 = await ctx.http.get(`${API}/topics?level=A1`).set(bearer(u.token));
    expect(a1.body.items.every((t: { level: string }) => t.level === 'A1')).toBe(true);
    const bad = await ctx.http.get(`${API}/topics?level=Z9`).set(bearer(u.token));
    expect(bad.status).toBe(400);
    const missing = await ctx.http.get(`${API}/topics/999999`).set(bearer(u.token));
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('TOPIC_NOT_FOUND');
  });

  it('урок слов: карточки по блокам, ответы, повтор ошибки, завершение с XP и серией', async () => {
    const home = await ctx.http.get(`${API}/home`).set(bearer(u.token));
    const step = home.body.daily_plan.find((s: { step: string }) => s.step === 'words');
    const start = await ctx.http
      .post(`${API}/sessions`)
      .set(bearer(u.token))
      .send({ kind: 'words', topic_id: step.topic_id, count: 5 });
    expect(start.status).toBe(201);
    const attempt = start.body;
    expect(attempt.intro_cards).toHaveLength(5);
    expect(attempt.intro_cards.every((c: { block: number }) => c.block === 0)).toBe(true);
    expect(JSON.stringify(attempt.items)).not.toMatch(/correct_answers/);

    // Завершить раньше времени нельзя.
    const early = await ctx.http
      .post(`${API}/sessions/${attempt.attempt_id}/finish`)
      .set(bearer(u.token));
    expect(early.status).toBe(409);
    expect(early.body.error.code).toBe('LESSON_INCOMPLETE');

    // Активная сессия восстанавливается.
    const active = await ctx.http.get(`${API}/sessions/active`).set(bearer(u.token));
    expect(active.body.attempt.attempt_id).toBe(attempt.attempt_id);

    const first = attempt.items[0] as Item;
    const responses = await answerAll(attempt.attempt_id, attempt.items, true);
    expect(responses[0].is_correct).toBe(false);
    expect(responses[0].retry_item).not.toBeNull();

    // Восстановление урока: отвеченные задания несут блок знакомства, карточки не повторяются.
    const restored = await ctx.http.get(`${API}/sessions/active`).set(bearer(u.token));
    expect(restored.body.attempt.answered.length).toBeGreaterThan(0);
    for (const a of restored.body.attempt.answered as { item_id: number; block: number | null }[]) {
      const original = (attempt.items as Item[]).find((i) => i.item_id === a.item_id);
      if (original) expect(a.block).toBe(original.block);
    }

    // Повторная отправка ответа идемпотентна.
    const replay = await ctx.http
      .post(`${API}/sessions/${attempt.attempt_id}/answers`)
      .set(bearer(u.token))
      .send({ item_id: first.item_id, answer: 'another', time_ms: 1000 });
    expect(replay.status).toBe(200);
    expect(replay.body.is_correct).toBe(false);

    const finish = await ctx.http
      .post(`${API}/sessions/${attempt.attempt_id}/finish`)
      .set(bearer(u.token));
    expect(finish.status).toBe(200);
    expect(finish.body.xp_earned).toBeGreaterThan(0);
    expect(finish.body.streak).toMatchObject({ current: 1, increased: true });
    expect(finish.body.words_introduced).toHaveLength(5);

    const again = await ctx.http
      .post(`${API}/sessions/${attempt.attempt_id}/finish`)
      .set(bearer(u.token));
    expect(again.status).toBe(200);
    expect(again.body.xp_earned).toBe(finish.body.xp_earned);

    const { rows } = await ctx.pool.query(
      'SELECT COALESCE(SUM(amount),0)::int AS xp FROM xp_ledger WHERE user_id = $1',
      [u.userId],
    );
    expect(rows[0].xp).toBe(finish.body.xp_earned);
    const me = await ctx.http.get(`${API}/me`).set(bearer(u.token));
    expect(me.body.xp_total).toBe(finish.body.xp_earned);
    expect(me.body.streak.current).toBe(1);

    const lb = await ctx.http.get(`${API}/leaderboard?period=week`).set(bearer(u.token));
    expect(lb.status).toBe(200);
    expect(lb.body.me).toMatchObject({ rank: 1, xp: finish.body.xp_earned, hidden: false });
    expect(lb.body.items[0]).toMatchObject({ is_me: true, xp: finish.body.xp_earned });

    // После завершения: повтор старого ответа идемпотентен, чужое задание → 404.
    const late = await ctx.http
      .post(`${API}/sessions/${attempt.attempt_id}/answers`)
      .set(bearer(u.token))
      .send({ item_id: first.item_id, answer: 'x', time_ms: 1000 });
    expect(late.status).toBe(200);
    const unknown = await ctx.http
      .post(`${API}/sessions/${attempt.attempt_id}/answers`)
      .set(bearer(u.token))
      .send({ item_id: first.item_id + 100000, answer: 'x', time_ms: 1000 });
    expect(unknown.status).toBe(404);
  });

  it('чужую попытку не видно', async () => {
    const other = await onboardedUser(ctx, 2002);
    const { rows } = await ctx.pool.query(
      'SELECT id FROM lesson_attempts WHERE user_id = $1 LIMIT 1',
      [u.userId],
    );
    const res = await ctx.http
      .post(`${API}/sessions/${rows[0].id}/finish`)
      .set(bearer(other.token));
    expect(res.status).toBe(404);
  });

  it('урок грамматики: теория, 10 заданий, прохождение при точности ≥ 70%', async () => {
    const sections = await ctx.http.get(`${API}/grammar/sections`).set(bearer(u.token));
    expect(sections.status).toBe(200);
    const lessonId = sections.body.sections[0].lessons[0].id;
    const theory = await ctx.http.get(`${API}/grammar/lessons/${lessonId}`).set(bearer(u.token));
    expect(theory.status).toBe(200);
    expect(theory.body.theory_md.length).toBeGreaterThan(50);
    const start = await ctx.http
      .post(`${API}/sessions`)
      .set(bearer(u.token))
      .send({ kind: 'grammar', lesson_id: lessonId });
    expect(start.status).toBe(201);
    expect(start.body.items).toHaveLength(10);
    await answerAll(start.body.attempt_id, start.body.items);
    const finish = await ctx.http
      .post(`${API}/sessions/${start.body.attempt_id}/finish`)
      .set(bearer(u.token));
    expect(finish.body).toMatchObject({ passed: true, correct: 10, total: 10 });
    const after = await ctx.http.get(`${API}/grammar/sections`).set(bearer(u.token));
    const lesson = after.body.sections[0].lessons.find((l: { id: number }) => l.id === lessonId);
    expect(lesson.status).toBe('passed');
  });

  it('повторение: после урока слов появляются слова к повторению (или пусто → 409)', async () => {
    const due = await ctx.http.get(`${API}/review/due`).set(bearer(u.token));
    expect(due.status).toBe(200);
    const res = await ctx.http
      .post(`${API}/sessions`)
      .set(bearer(u.token))
      .send({ kind: 'review' });
    if (due.body.count === 0) {
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('NOTHING_TO_REVIEW');
    } else {
      expect(res.status).toBe(201);
    }
  });

  it('статистика пользователя', async () => {
    const res = await ctx.http.get(`${API}/me/stats?range=7d`).set(bearer(u.token));
    expect(res.status).toBe(200);
    const bad = await ctx.http.get(`${API}/me/stats?range=week`).set(bearer(u.token));
    expect(bad.status).toBe(422);
  });

  it('скрытие из рейтинга убирает пользователя из таблицы', async () => {
    const hide = await ctx.http
      .patch(`${API}/me`)
      .set(bearer(u.token))
      .send({ leaderboard_visible: false });
    expect(hide.status).toBe(200);
    const lb = await ctx.http.get(`${API}/leaderboard`).set(bearer(u.token));
    expect(lb.body.me.hidden).toBe(true);
    expect(lb.body.items.some((i: { is_me: boolean }) => i.is_me)).toBe(false);
    await ctx.http.patch(`${API}/me`).set(bearer(u.token)).send({ leaderboard_visible: true });
    const back = await ctx.http.get(`${API}/leaderboard`).set(bearer(u.token));
    expect(back.body.me.rank).toBe(1);
  });

  it('события: принимаются свои сессии и разрешённые имена, остальное отклоняется поштучно', async () => {
    const now = new Date().toISOString();
    const fresh = crypto.randomUUID();
    const res = await ctx.http
      .post(`${API}/events`)
      .set(bearer(u.token))
      .send({
        events: [
          {
            name: 'screen_view',
            app_session_id: u.appSessionId,
            client_ts: now,
            props: { screen: 'home' },
          },
          { name: 'session_heartbeat', app_session_id: fresh, client_ts: now },
          { name: 'lesson_completed', app_session_id: u.appSessionId, client_ts: now },
          {
            name: 'screen_view',
            app_session_id: u.appSessionId,
            client_ts: now,
            props: { screen: 'nope' },
          },
          {
            name: 'screen_view',
            app_session_id: u.appSessionId,
            client_ts: '2020-01-01T00:00:00Z',
            props: { screen: 'home' },
          },
        ],
      });
    expect(res.status).toBe(202);
    expect(res.body).toEqual({ accepted: 2, rejected: 3 });
    // Новая сессия создана для этого пользователя; другой пользователь её использовать не может.
    const other = await onboardedUser(ctx, 2003);
    const stolen = await ctx.http
      .post(`${API}/events`)
      .set(bearer(other.token))
      .send({ events: [{ name: 'session_heartbeat', app_session_id: fresh, client_ts: now }] });
    expect(stolen.body).toEqual({ accepted: 0, rejected: 1 });
  });

  it('лимит ответов: 60 в минуту, дальше 429 с Retry-After', async () => {
    const limited = await onboardedUser(ctx, 2004);
    let last = 0;
    let retryAfter: string | undefined;
    for (let i = 0; i < 61; i++) {
      const res = await ctx.http
        .post(`${API}/sessions/1/answers`)
        .set(bearer(limited.token))
        .send({});
      last = res.status;
      retryAfter = res.headers['retry-after'];
    }
    expect(last).toBe(429);
    expect(Number(retryAfter)).toBeGreaterThan(0);
  });
});
