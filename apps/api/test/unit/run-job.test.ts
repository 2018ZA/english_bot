import { describe, expect, it } from 'vitest';
import { schedule } from '../../src/worker/jobs';
import { parseJobArgs } from '../../src/scripts/run-job';

describe('run-job: аргументы', () => {
  it('принимает имя задачи и необязательные данные', () => {
    expect(parseJobArgs(['leaderboard_reconcile'])).toEqual({
      name: 'leaderboard_reconcile',
      data: {},
    });
    expect(parseJobArgs(['leaderboard_snapshot', '{"period":"week"}'])).toEqual({
      name: 'leaderboard_snapshot',
      data: { period: 'week' },
    });
  });

  it('отклоняет неизвестную задачу и не-объект в данных', () => {
    expect(() => parseJobArgs([])).toThrow('Задача:');
    expect(() => parseJobArgs(['drop_database'])).toThrow('Задача:');
    expect(() => parseJobArgs(['churn_nightly', 'not json'])).toThrow('JSON-объект');
    expect(() => parseJobArgs(['churn_nightly', '[1]'])).toThrow('JSON-объект');
    expect(() => parseJobArgs(['churn_nightly', 'null'])).toThrow('JSON-объект');
  });
});

describe('schedule: сверка аналитики (AN-09)', () => {
  it('включается флагом и идёт по понедельникам в поясе отчёта', () => {
    expect(schedule('Europe/Moscow').some((e) => e.name === 'analytics_reconcile')).toBe(false);
    expect(schedule('Europe/Berlin', { reconcile: true })).toContainEqual({
      name: 'analytics_reconcile',
      pattern: '0 5 * * 1',
      tz: 'Europe/Berlin',
    });
  });
});
