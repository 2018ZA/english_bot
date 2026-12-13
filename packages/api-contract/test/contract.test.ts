import { describe, expect, it } from 'vitest';
import {
  answerRequestSchema,
  authRequestSchema,
  clientEventPropsSchemas,
  createReferralLinkRequestSchema,
  ERROR_CODES,
  fsrsSettingsSchema,
  isNicknameFormatValid,
  isValidTimezone,
  normalizeAnswer,
  onboardingRequestSchema,
  patchMeRequestSchema,
  patchSettingsRequestSchema,
  platformSchema,
  startSessionRequestSchema,
  activityQuerySchema,
  paginationQuerySchema,
} from '../src/index';

describe('normalizeAnswer', () => {
  it.each([
    [' Яблоко ', 'яблоко'],
    ['I’m', "i'm"],
    ['I  am\thappy', 'i am happy'],
    ['I\u02BCm fine.', "i'm fine"],
    ['Do you like tea ?', 'do you like tea'],
    ['Wow!!!', 'wow'],
    ['e\u0301', '\u00e9'],
  ])('%s → %s', (input, expected) => {
    expect(normalizeAnswer(input)).toBe(expected);
  });
});

describe('isNicknameFormatValid (BE-05)', () => {
  it.each(['Сова-4821', 'Lisa_99', 'Big Cat'])('допустим: %s', (n) => {
    expect(isNicknameFormatValid(n)).toBe(true);
  });
  it.each(['ab', 'a'.repeat(21), 'Lisa!', ' Lisa', 'Lisa '])('недопустим: "%s"', (n) => {
    expect(isNicknameFormatValid(n)).toBe(false);
  });
});

describe('схемы запросов', () => {
  it('лишние поля отклоняются', () => {
    expect(
      authRequestSchema.safeParse({ app_session_id: crypto.randomUUID(), xp: 100 }).success,
    ).toBe(false);
    expect(
      answerRequestSchema.safeParse({ item_id: 1, answer: 'a', time_ms: 1, xp: 5 }).success,
    ).toBe(false);
  });

  it('неизвестная платформа → unknown', () => {
    expect(platformSchema.parse('symbian')).toBe('unknown');
  });

  it('PATCH /me: daily_goal_min = 20 отклоняется, пустой объект отклоняется', () => {
    expect(patchMeRequestSchema.safeParse({ daily_goal_min: 20 }).success).toBe(false);
    expect(patchMeRequestSchema.safeParse({}).success).toBe(false);
    expect(patchMeRequestSchema.safeParse({ timezone: 'Mars/Base' }).success).toBe(false);
    expect(patchMeRequestSchema.parse({ timezone: 'Asia/Yekaterinburg' })).toEqual({
      timezone: 'Asia/Yekaterinburg',
    });
    expect(patchMeRequestSchema.safeParse({ reminder_time: '25:00' }).success).toBe(false);
  });

  it('онбординг: пропуск и полный вариант', () => {
    expect(onboardingRequestSchema.parse({ skipped: true })).toEqual({ skipped: true });
    expect(
      onboardingRequestSchema.safeParse({
        skipped: false,
        goal: 'work',
        daily_goal_min: 10,
        level: 'B1',
      }).success,
    ).toBe(true);
  });

  it('старт урока: count по умолчанию 10, неизвестный kind отклоняется', () => {
    expect(startSessionRequestSchema.parse({ kind: 'words', topic_id: 3 })).toEqual({
      kind: 'words',
      topic_id: 3,
      count: 10,
    });
    expect(startSessionRequestSchema.safeParse({ kind: 'cheat' }).success).toBe(false);
  });

  it('реферальная ссылка: имя обязательно, до 100 символов', () => {
    expect(createReferralLinkRequestSchema.safeParse({ name: '', channel: 'ads' }).success).toBe(
      false,
    );
    expect(
      createReferralLinkRequestSchema.safeParse({ name: 'x'.repeat(101), channel: 'ads' }).success,
    ).toBe(false);
    expect(
      createReferralLinkRequestSchema.safeParse({ name: 'Пост', channel: 'ads' }).success,
    ).toBe(true);
  });

  it('настройки: границы и fast < slow', () => {
    expect(patchSettingsRequestSchema.safeParse({ churn_threshold_days: 5 }).success).toBe(false);
    expect(patchSettingsRequestSchema.safeParse({ churn_threshold_days: 21 }).success).toBe(true);
    expect(
      fsrsSettingsSchema.safeParse({ request_retention: 0.9, fast_ms: 3000, slow_ms: 2000 })
        .success,
    ).toBe(false);
  });

  it('activity: compare → boolean, значения по умолчанию', () => {
    expect(
      activityQuerySchema.parse({ from: '2026-12-01', to: '2026-12-13', compare: 'true' }),
    ).toMatchObject({
      compare: true,
      metric: 'active_users',
      granularity: 'day',
    });
  });

  it('пагинация', () => {
    expect(paginationQuerySchema.parse({})).toEqual({ page: 1, page_size: 20 });
    expect(paginationQuerySchema.safeParse({ page_size: '101' }).success).toBe(false);
  });

  it('props клиентских событий строгие', () => {
    expect(clientEventPropsSchemas.screen_view.safeParse({ screen: 'home' }).success).toBe(true);
    expect(clientEventPropsSchemas.screen_view.safeParse({ screen: 'secret' }).success).toBe(false);
    expect(clientEventPropsSchemas.session_heartbeat.safeParse({ name: 'x' }).success).toBe(false);
  });
});

describe('справочники', () => {
  it('каждый код ошибки имеет HTTP-статус', () => {
    for (const statuses of Object.values(ERROR_CODES)) expect(statuses.length).toBeGreaterThan(0);
  });
  it('isValidTimezone', () => {
    expect(isValidTimezone('Europe/Moscow')).toBe(true);
    expect(isValidTimezone('UTC')).toBe(true);
    expect(isValidTimezone('Nowhere/City')).toBe(false);
  });
});
