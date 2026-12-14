import { describe, expect, it } from 'vitest';
import { isReportTimezone } from '../../src/domain/time';
import {
  buildIntervals,
  changePct,
  cohortStart,
  lifecycleTransitions,
  periodDays,
  previousPeriod,
  retentionCells,
} from '../../src/domain/analytics';

const now = new Date('2026-12-13T09:00:00Z');

describe('периоды и изменения', () => {
  it('предыдущий период той же длины', () => {
    expect(previousPeriod('2026-11-14', '2026-12-13')).toEqual({
      from: '2026-10-15',
      to: '2026-11-13',
    });
    expect(periodDays('2026-12-13', '2026-12-13')).toBe(1);
  });
  it('change_pct', () => {
    expect(changePct(140, 118)).toBe(18.6);
    expect(changePct(95, 0)).toBeNull();
    expect(changePct(null, 5)).toBeNull();
  });
});

describe('buildIntervals (AN-05)', () => {
  it('дни: последний день неполный', () => {
    const r = buildIntervals('2026-12-12', '2026-12-13', 'day', 'Europe/Moscow', now);
    expect(r.map((i) => [i.start, i.partial])).toEqual([
      ['2026-12-12', false],
      ['2026-12-13', true],
    ]);
    expect(r[0]?.startUtc.toISOString()).toBe('2026-12-11T21:00:00.000Z');
  });
  it('часы: 24 точки на сутки', () => {
    const r = buildIntervals('2026-12-10', '2026-12-10', 'hour', 'Europe/Moscow', now);
    expect(r).toHaveLength(24);
    expect(r[0]?.start).toBe('2026-12-10T00:00');
  });
  it('недели с понедельника, обрезанные края partial', () => {
    const r = buildIntervals('2026-11-04', '2026-11-30', 'week', 'Europe/Moscow', now);
    expect(r[0]).toMatchObject({ start: '2026-11-02', partial: true });
    expect(r[1]).toMatchObject({ start: '2026-11-09', partial: false });
    expect(r.at(-1)).toMatchObject({ start: '2026-11-30', partial: true });
  });
  it('месяцы и годы', () => {
    expect(buildIntervals('2026-01-01', '2026-12-31', 'month', 'UTC', now)).toHaveLength(12);
    expect(
      buildIntervals('2025-06-01', '2026-12-13', 'year', 'UTC', now).map((i) => i.start),
    ).toEqual(['2025-01-01', '2026-01-01']);
  });
});

describe('lifecycleTransitions (AN-03)', () => {
  it('последняя активность 1 декабря, порог 14 → churned 15 декабря; активность 20 → returned', () => {
    expect(lifecycleTransitions('2026-11-25', ['2026-12-01'], 14, '2026-12-16')).toEqual([
      { type: 'churned', date: '2026-12-15' },
    ]);
    expect(
      lifecycleTransitions('2026-11-25', ['2026-12-01', '2026-12-20'], 14, '2026-12-21'),
    ).toEqual([
      { type: 'churned', date: '2026-12-15' },
      { type: 'returned', date: '2026-12-20' },
    ]);
  });
  it('активность ровно на 14-й день — ухода нет; до наступления даты — нет события', () => {
    expect(lifecycleTransitions('2026-12-01', ['2026-12-15'], 14, '2026-12-20')).toEqual([]);
    expect(lifecycleTransitions('2026-12-01', [], 14, '2026-12-14')).toEqual([]);
    expect(lifecycleTransitions('2026-12-01', [], 14, '2026-12-15')).toEqual([
      { type: 'churned', date: '2026-12-15' },
    ]);
  });
  it('смена порога пересчитывает', () => {
    expect(lifecycleTransitions('2026-11-15', ['2026-11-20'], 14, '2026-12-10')).toEqual([
      { type: 'churned', date: '2026-12-04' },
    ]);
    expect(lifecycleTransitions('2026-11-15', ['2026-11-20'], 21, '2026-12-10')).toEqual([]);
  });
});

describe('retentionCells (AN-06)', () => {
  it('10 человек: 3 активны в день 7, ещё 2 только в день 10 → classic 30%, rolling 50%', () => {
    const members = Array.from({ length: 10 }, (_, i) => ({
      registeredDate: '2026-11-02',
      activeDates: new Set(i < 3 ? ['2026-11-09'] : i < 5 ? ['2026-11-12'] : []),
      deletedDate: null,
    }));
    expect(retentionCells(members, [7], 'classic', '2026-12-13')[0]).toEqual({
      day: 7,
      value_pct: 30,
      users: 3,
    });
    expect(retentionCells(members, [7], 'rolling', '2026-12-13')[0]).toEqual({
      day: 7,
      value_pct: 50,
      users: 5,
    });
  });
  it('день не наступил → null, а не 0', () => {
    const members = [
      { registeredDate: '2026-12-10', activeDates: new Set<string>(), deletedDate: null },
    ];
    expect(retentionCells(members, [1, 7], 'classic', '2026-12-13')).toEqual([
      { day: 1, value_pct: 0, users: 0 },
      { day: 7, value_pct: null, users: null, reason: 'day_not_reached' },
    ]);
    expect(retentionCells([], [1], 'classic', '2026-12-13')[0]).toEqual({
      day: 1,
      value_pct: null,
      users: null,
    });
  });
  it('удалённые неактивны после даты удаления', () => {
    const members = [
      {
        registeredDate: '2026-11-01',
        activeDates: new Set(['2026-11-08']),
        deletedDate: '2026-11-05',
      },
    ];
    expect(retentionCells(members, [7], 'rolling', '2026-12-13')[0]?.users).toBe(0);
  });
  it('начало когорты', () => {
    expect(cohortStart('2026-11-05', 'week')).toBe('2026-11-02');
    expect(cohortStart('2026-11-05', 'month')).toBe('2026-11-01');
  });
});

describe('isReportTimezone (AN-02)', () => {
  it('принимает пояса со смещением, кратным часу, в том числе с летним временем', () => {
    expect(isReportTimezone('Europe/Moscow')).toBe(true);
    expect(isReportTimezone('Europe/Berlin')).toBe(true);
    expect(isReportTimezone('UTC')).toBe(true);
  });
  it('отклоняет неизвестные пояса и смещения +5:30, +5:45, −3:30', () => {
    expect(isReportTimezone('Mars/Base')).toBe(false);
    expect(isReportTimezone('Asia/Kolkata')).toBe(false);
    expect(isReportTimezone('Asia/Kathmandu')).toBe(false);
    expect(isReportTimezone('America/St_Johns')).toBe(false);
  });
});
