import { describe, expect, it } from 'vitest';
import { compare, toleranceFor } from '../../src/modules/admin/reconciliation';

const period = { from: '2025-10-01', to: '2025-10-31' };

describe('сверка: допуски и сравнение (AN-09)', () => {
  it('допуск 0 для счётчиков, 0,1 п. п. для долей, единица округления для средних', () => {
    expect(toleranceFor('overview.churned_users')).toBe(0);
    expect(toleranceFor('flow.week.net.2025-10-06')).toBe(0);
    expect(toleranceFor('overview.churn_rate')).toBe(0.001);
    expect(toleranceFor('link.3.retention_d7')).toBe(0.001);
    expect(toleranceFor('retention.week.classic.2025-10-06.d7.pct')).toBe(0.1);
    expect(toleranceFor('overview.dau_avg')).toBe(0.1);
    expect(toleranceFor('distribution.active_users.heatmap.1.10')).toBe(0.01);
    expect(toleranceFor('activity.avg_time_per_user_s.day.2025-10-01')).toBe(1);
  });

  it('отсутствующий ключ считается нулём, null совпадает только с null', () => {
    const api = new Map<string, number | null>([
      ['a.count', 3],
      ['a.zero', 0],
      ['a.null', null],
      ['a.rate', 0.1234],
    ]);
    const sql = new Map<string, number | null>([
      ['a.count', 3],
      ['a.null', null],
      ['a.rate', 0.1236],
      ['a.extra', 1],
    ]);
    const res = compare(api, sql, period);
    const by = Object.fromEntries(res.map((r) => [r.check, r]));
    expect(by['a.count']?.status).toBe('passed');
    expect(by['a.zero']).toMatchObject({ sql_value: 0, status: 'passed' });
    expect(by['a.null']?.status).toBe('passed');
    expect(by['a.extra']).toMatchObject({ api_value: 0, sql_value: 1, status: 'failed' });
    expect(by['a.rate']?.status).toBe('failed'); // счётчик: допуск 0
    expect(
      compare(new Map([['x.churn_rate', 0.1234]]), new Map([['x.churn_rate', 0.1236]]), period)[0]
        ?.status,
    ).toBe('passed');
    expect(compare(new Map([['x.pct', null]]), new Map([['x.pct', 0]]), period)[0]?.status).toBe(
      'failed',
    );
  });
});
