import { describe, expect, it, vi } from 'vitest';
import { AdminApi, ApiError, toQuery } from '../src/api/client';
import { carryPeriod } from '../src/App';
import {
  compact,
  niceTicks,
  placeLabels,
  textWidth,
  tickFormat,
} from '../src/components/charts/scale';
import {
  formatBucket,
  formatChange,
  formatDuration,
  formatMetric,
  trendOf,
} from '../src/lib/format';
import {
  filtersToParams,
  hourAllowed,
  parseFilters,
  periodDays,
  presetRange,
  todayIn,
} from '../src/lib/period';
import { resolveMetric } from '../src/pages/ActivityPage';
import { fileKey } from '../src/pages/ContentPage';
import { fieldIssue, settingsComplete, settingsDiff } from '../src/pages/SettingsPage';

describe('период', () => {
  const today = '2026-12-13';

  it('по умолчанию — 30 дней по дням', () => {
    expect(parseFilters(new URLSearchParams(), today)).toEqual({
      from: '2026-11-14',
      to: today,
      granularity: 'day',
      preset: '30d',
    });
  });

  it('пресеты считаются от сегодняшнего дня в поясе отчётов', () => {
    expect(presetRange('today', today)).toEqual({ from: today, to: today });
    expect(presetRange('7d', today)).toEqual({ from: '2026-12-07', to: today });
    expect(periodDays(presetRange('year', today).from, today)).toBe(365);
    expect(todayIn('Asia/Vladivostok', new Date('2026-12-13T20:00:00Z'))).toBe('2026-12-14');
    expect(todayIn('Europe/Moscow', new Date('2026-12-13T20:00:00Z'))).toBe('2026-12-13');
  });

  it('ссылка с фильтрами восстанавливает тот же период и шаг', () => {
    const custom = {
      from: '2026-10-01',
      to: '2026-10-20',
      granularity: 'hour' as const,
      preset: 'custom' as const,
    };
    const params = filtersToParams(custom);
    expect(parseFilters(params, today, { allowHour: true })).toEqual(custom);
    expect(filtersToParams({ ...custom, preset: '7d' }).toString()).toBe(
      'preset=7d&granularity=hour',
    );
  });

  it('час доступен только для периода до 31 дня и только где разрешён', () => {
    expect(hourAllowed('2026-11-13', '2026-12-13')).toBe(true);
    expect(hourAllowed('2026-11-12', '2026-12-13')).toBe(false);
    const long = new URLSearchParams('from=2026-01-01&to=2026-12-13&granularity=hour');
    expect(parseFilters(long, today, { allowHour: true }).granularity).toBe('day');
    const short = new URLSearchParams('preset=7d&granularity=hour');
    expect(parseFilters(short, today).granularity).toBe('day');
    expect(parseFilters(short, today, { allowHour: true }).granularity).toBe('hour');
  });

  it('некорректные даты и шаг заменяются умолчаниями', () => {
    expect(parseFilters(new URLSearchParams('from=2026-12-10&to=2026-12-01'), today).preset).toBe(
      '30d',
    );
    expect(
      parseFilters(new URLSearchParams('from=bad&to=2026-12-01&granularity=decade'), today),
    ).toMatchObject({ preset: '30d', granularity: 'day' });
  });

  it('при переходе между отчётами переносится только период', () => {
    expect(carryPeriod('?preset=7d&granularity=hour&metric=sessions')).toBe('?preset=7d');
    expect(carryPeriod('')).toBe('');
  });
});

describe('форматирование', () => {
  it('рост оттока — плохо, рост DAU — хорошо, null — нейтрально', () => {
    expect(trendOf('churned_users', 18.6)).toBe('bad');
    expect(trendOf('churn_rate', -5)).toBe('good');
    expect(trendOf('dau_avg', 3)).toBe('good');
    expect(trendOf('dau_avg', -3)).toBe('bad');
    expect(trendOf('wau', null)).toBe('neutral');
  });

  it('изменение и значения метрик', () => {
    expect(formatChange(null)).toBe('—');
    expect(formatChange(18.6)).toBe('+18,6%');
    expect(formatChange(-2)).toBe('-2%');
    expect(formatMetric('churn_rate', 0.125)).toBe('12,5%');
    expect(formatMetric('avg_time_per_user_s', 725)).toBe('12 мин 5 с');
    expect(formatDuration(30)).toBe('30 с');
    expect(formatBucket('2026-12-13T09:00', 'hour')).toBe('13.12 09:00');
    expect(formatBucket('2026-12-01', 'month')).toBe('12.2026');
  });

  it('деления оси и подписи', () => {
    expect(niceTicks(0, 87)).toEqual([0, 25, 50, 75, 100]);
    expect(niceTicks(-30, 50)).toEqual([-40, -20, 0, 20, 40, 60]);
    // Подписи дробных делений не округляются до соседних значений.
    const small = niceTicks(0, 1);
    expect(small.map(tickFormat(small))).toEqual(['0', '0,25', '0,5', '0,75', '1']);
    const big = [0, 5000, 10000, 15000];
    expect(tickFormat(big)(15000)).toBe(compact.format(15000));
  });

  it('подписи оси X не налезают друг на друга и на длинную последнюю', () => {
    const days = Array.from({ length: 30 }, (_, i) => `${String(i + 1).padStart(2, '0')}.11`);
    const wide = (i: number) => 44 + (i / 29) * 1000;
    const shown = [...placeLabels(days, wide)].sort((a, b) => a - b);
    expect(shown[0]).toBe(0);
    expect(shown.at(-1)).toBe(29);
    expect(shown.length).toBeGreaterThan(8);
    // Узкий график — меньше подписей, но крайние на месте.
    const narrow = placeLabels(days, (i) => 44 + (i / 29) * 300);
    expect(narrow.size).toBeLessThan(shown.length);
    expect(narrow.has(0) && narrow.has(29)).toBe(true);

    // Длинная последняя подпись («неполный интервал») вытесняет соседей, а не перекрывает их.
    const labels = [...days.slice(0, 29), '30.11 (неполный интервал)'];
    const x = (i: number) => 44 + (i / 29) * 664;
    const idx = [...placeLabels(labels, x)].sort((a, b) => a - b);
    const lastStart = x(29) - textWidth(labels[29] as string);
    const prev = idx.at(-2) as number;
    expect(idx.at(-1)).toBe(29);
    expect(x(prev) + textWidth(labels[prev] as string) / 2).toBeLessThan(lastStart);
    expect(placeLabels(['a'], x)).toEqual(new Set([0]));
  });
});

describe('экраны: логика', () => {
  const settings = {
    churn_threshold_days: 14,
    report_timezone: 'Europe/Moscow',
    xp_rules: {
      new_word_correct: 10,
      review_correct: 5,
      grammar_correct: 10,
      lesson_bonus: 20,
      daily_cap: 2000,
      min_answer_ms: 300,
    },
    fsrs: { request_retention: 0.9, fast_ms: 2500, slow_ms: 10000 },
    features: { reminders: false },
  };

  it('настройки: в PATCH только изменённые поля, вложенные — частично', () => {
    expect(settingsDiff(settings, settings)).toEqual({});
    expect(
      settingsDiff(settings, {
        ...settings,
        churn_threshold_days: 21,
        xp_rules: { ...settings.xp_rules, review_correct: 7 },
      }),
    ).toEqual({
      churn_threshold_days: 21,
      xp_rules: { review_correct: 7 },
    });
    expect(settingsComplete({ ...settings, churn_threshold_days: Number.NaN })).toBe(false);
  });

  it('ошибка валидации сервера раскладывается по полю', () => {
    const e = new ApiError(422, 'VALIDATION_ERROR', 'bad', [
      { field: 'churn_threshold_days', issue: 'Too small' },
    ]);
    expect(fieldIssue(e)).toEqual({ field: 'churn_threshold_days', message: 'Too small' });
    expect(fieldIssue(new ApiError(500, 'INTERNAL_ERROR', 'x'))).toBeNull();
  });

  it('скользящие WAU/MAU только по дням', () => {
    expect(resolveMetric('wau_rolling', 'day')).toBe('wau_rolling');
    expect(resolveMetric('wau_rolling', 'week')).toBe('active_users');
    expect(resolveMetric('nonsense', 'day')).toBe('active_users');
  });

  it('отпечаток файла импорта меняется вместе с типом и файлом', () => {
    const f = new File(['{}'], 'words.json', { lastModified: 1 });
    expect(fileKey('words', f)).not.toBe(fileKey('topics', f));
    expect(fileKey('words', f)).toBe(
      fileKey('words', new File(['{}'], 'words.json', { lastModified: 1 })),
    );
  });
});

describe('AdminApi', () => {
  const store = () => {
    const m = new Map<string, string>();
    return {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      removeItem: (k: string) => void m.delete(k),
    };
  };

  it('строка запроса пропускает пустые значения', () => {
    expect(toQuery({ a: 1, b: '', c: undefined, d: null, e: true })).toBe('?a=1&e=true');
    expect(toQuery({})).toBe('');
  });

  it('401 сбрасывает токен и сообщает подписчикам', async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(JSON.stringify({ error: { code: 'UNAUTHORIZED', message: 'x' } }), {
          status: 401,
        }),
    );
    const s = store();
    const api = new AdminApi('/api/v1', fetchImpl as unknown as typeof fetch, s);
    api.setToken('t');
    const listener = vi.fn();
    api.onUnauthorized(listener);
    await expect(api.get('/admin/overview')).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    expect(listener).toHaveBeenCalled();
    expect(api.authenticated).toBe(false);
    expect(s.getItem('admin_token')).toBeNull();
  });

  it('скачивание берёт имя файла из Content-Disposition', async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response('a;b', {
          status: 200,
          headers: {
            'Content-Disposition': 'attachment; filename="overview_2026-11-14_2026-12-13.csv"',
          },
        }),
    );
    const api = new AdminApi('/api/v1', fetchImpl as unknown as typeof fetch, store());
    api.setToken('t');
    const { fileName } = await api.download('/admin/export/overview.csv', {
      from: '2026-11-14',
      to: '2026-12-13',
    });
    expect(fileName).toBe('overview_2026-11-14_2026-12-13.csv');
    expect(fetchImpl).toHaveBeenCalledWith(
      '/api/v1/admin/export/overview.csv?from=2026-11-14&to=2026-12-13',
      expect.objectContaining({ method: 'GET' }),
    );
  });

  it('файл отправляется multipart без Content-Type JSON', async () => {
    const fetchImpl = vi.fn(
      async (_url: string, _init: RequestInit) => new Response('{}', { status: 200 }),
    );
    const api = new AdminApi('/api/v1', fetchImpl as unknown as typeof fetch, store());
    const form = new FormData();
    form.set('type', 'words');
    await api.upload('/admin/content/import', form);
    const init = fetchImpl.mock.calls[0]?.[1] as RequestInit;
    expect(init.body).toBe(form);
    expect((init.headers as Record<string, string>)['Content-Type']).toBeUndefined();
  });
});
