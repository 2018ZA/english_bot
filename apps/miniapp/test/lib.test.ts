import type { User } from '@english-bot/api-contract/client';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../src/api/client';
import { fatalFor, screenFor } from '../src/App';
import { planStepToRequest } from '../src/lib/lesson';
import { changedFields, filterZones, formFromUser, nicknameValid } from '../src/lib/settings';
import { calendarWeeks, formatAccuracy, heatBucket, niceMax } from '../src/lib/stats';
import { isTransient, parseStored } from '../src/pages/player/PlayerPage';

const user: User = {
  id: 1,
  nickname: 'Вася',
  avatar_seed: 's',
  role: 'user',
  level: 'A1',
  goal: 'travel',
  daily_goal_min: 10,
  timezone: 'Europe/Moscow',
  reminder_time: null,
  reminders_enabled: false,
  leaderboard_visible: true,
  onboarding_completed: true,
  xp_total: 0,
  streak: { current: 0, best: 0 },
  features: { reminders: false },
};

describe('настройки', () => {
  it('в PATCH уходят только изменённые поля', () => {
    const initial = formFromUser(user);
    expect(changedFields(initial, initial)).toEqual({});
    expect(
      changedFields(initial, {
        ...initial,
        timezone: 'Asia/Yekaterinburg',
        leaderboard_visible: false,
      }),
    ).toEqual({
      timezone: 'Asia/Yekaterinburg',
      leaderboard_visible: false,
    });
    expect(changedFields(initial, { ...initial, nickname: '  Вася  ' })).toEqual({});
    expect(changedFields(initial, { ...initial, nickname: 'Петя' })).toEqual({ nickname: 'Петя' });
  });

  it('проверяет псевдоним по правилам сервера', () => {
    expect(nicknameValid('ab')).toBe(false);
    expect(nicknameValid('abc')).toBe(true);
    expect(nicknameValid('Иван_Петров-2')).toBe(true);
    expect(nicknameValid('a'.repeat(21))).toBe(false);
    expect(nicknameValid('bad!name')).toBe(false);
  });

  it('ищет часовой пояс без учёта регистра и разделителей', () => {
    const zones = ['Europe/Moscow', 'Asia/Yekaterinburg', 'America/New_York'];
    expect(filterZones(zones, 'new york')).toEqual(['America/New_York']);
    expect(filterZones(zones, 'MOSC')).toEqual(['Europe/Moscow']);
    expect(filterZones(zones, ' ')).toEqual(zones);
  });
});

describe('статистика', () => {
  it('корзины тепловой карты: 0, 1, 2–3, 4+', () => {
    expect([0, 1, 2, 3, 4, 9].map(heatBucket)).toEqual([0, 1, 2, 2, 3, 3]);
  });

  it('раскладывает 90 дней по неделям с понедельника', () => {
    const start = Date.UTC(2026, 8, 15); // вторник
    const days = Array.from({ length: 90 }, (_, i) => ({
      date: new Date(start + i * 86_400_000).toISOString().slice(0, 10),
      lessons: i % 5,
    }));
    const weeks = calendarWeeks(days);
    expect(weeks[0]?.[0]).toBeNull();
    expect(weeks[0]?.[1]?.date).toBe('2026-09-15');
    expect(weeks.flat().filter(Boolean)).toHaveLength(90);
    expect(weeks.every((w) => w.length <= 7)).toBe(true);
  });

  it('форматирует точность и ось графика', () => {
    expect(formatAccuracy(null, '—')).toBe('—');
    expect(formatAccuracy(0.874, '—')).toBe('87%');
    expect([0, 3, 7, 30, 101, 499].map(niceMax)).toEqual([10, 10, 10, 50, 200, 500]);
  });
});

describe('маршруты и ошибки входа', () => {
  it('сопоставляет путь экрану аналитики', () => {
    expect(screenFor('/')).toBe('home');
    expect(screenFor('/topics/5')).toBe('topic');
    expect(screenFor('/grammar/lessons/3')).toBe('lesson_theory');
    expect(screenFor('/lesson')).toBe('exercise');
    expect(screenFor('/unknown')).toBeNull();
  });

  it('выбирает экран фатальной ошибки по коду', () => {
    expect(fatalFor(new ApiError(0, 'network', ''))).toBe('network');
    expect(fatalFor(new ApiError(403, 'USER_BLOCKED', ''))).toBe('blocked');
    expect(fatalFor(new ApiError(401, 'INIT_DATA_EXPIRED', ''))).toBe('restart');
    expect(fatalFor(new ApiError(500, 'INTERNAL_ERROR', ''))).toBe('generic');
    expect(fatalFor(new Error('x'))).toBe('generic');
  });
});

describe('плеер', () => {
  it('повторяет только сетевые ошибки и 5xx', () => {
    expect(isTransient(new ApiError(0, 'network', ''))).toBe(true);
    expect(isTransient(new ApiError(503, 'SERVICE_UNAVAILABLE', ''))).toBe(true);
    expect(isTransient(new ApiError(410, 'ATTEMPT_EXPIRED', ''))).toBe(false);
    expect(isTransient(new Error('x'))).toBe(false);
  });

  it('читает показанные блоки из CloudStorage только для той же попытки', () => {
    const raw = JSON.stringify({
      attempt_id: 7,
      intro_blocks: [0, 1, 'x'],
      saved_at: '2026-12-13T10:00:00Z',
    });
    expect(parseStored(raw, 7)).toEqual([0, 1]);
    expect(parseStored(raw, 8)).toEqual([]);
    expect(parseStored('{broken', 7)).toEqual([]);
    expect(parseStored(null, 7)).toEqual([]);
  });

  it('шаг плана дня превращается в запрос старта, число слов 1–15', () => {
    expect(planStepToRequest({ step: 'words', topic_id: 3, count: 40 })).toEqual({
      kind: 'words',
      topic_id: 3,
      count: 15,
    });
    expect(planStepToRequest({ step: 'review', count: 20 })).toEqual({ kind: 'review' });
    expect(planStepToRequest({ step: 'grammar', lesson_id: 2 })).toEqual({
      kind: 'grammar',
      lesson_id: 2,
    });
  });
});
