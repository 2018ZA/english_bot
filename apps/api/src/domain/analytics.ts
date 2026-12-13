import type { Granularity } from '@english-bot/api-contract';
import { DateTime } from 'luxon';
import { addDays, diffDays } from './time';

export interface Interval {
  /** Метка начала интервала: YYYY-MM-DD или YYYY-MM-DDTHH:00 для часов (в поясе отчёта). */
  start: string;
  startUtc: Date;
  endUtc: Date;
  partial: boolean;
}

export const MAX_DAYS: Record<Granularity, number> = {
  hour: 31,
  day: 366,
  week: 366 * 2,
  month: 366 * 5,
  year: 366 * 10,
};

/** Длина периода в днях включительно. */
export function periodDays(from: string, to: string): number {
  return diffDays(from, to) + 1;
}

/** Предыдущий период той же длины, заканчивающийся днём раньше `from` (AN-04). */
export function previousPeriod(from: string, to: string): { from: string; to: string } {
  const len = periodDays(from, to);
  return { from: addDays(from, -len), to: addDays(from, -1) };
}

/** Изменение в процентах; null, если предыдущее значение 0 или отсутствует (ADM-07, AN-04). */
export function changePct(value: number | null, previous: number | null): number | null {
  if (value === null || previous === null || previous === 0) return null;
  return Math.round(((value - previous) / previous) * 1000) / 10;
}

/**
 * Сетка интервалов в поясе отчёта (AN-05): границы часов, дней, ISO-недель (с понедельника),
 * месяцев и лет считаются в `tz`. Крайние интервалы, обрезанные периодом или ещё не
 * закончившиеся, помечаются `partial`.
 */
export function buildIntervals(
  from: string,
  to: string,
  granularity: Granularity,
  tz: string,
  now: Date,
): Interval[] {
  const periodStart = DateTime.fromISO(from, { zone: tz }).startOf('day');
  const periodEnd = DateTime.fromISO(to, { zone: tz }).plus({ days: 1 }).startOf('day');
  const unit = granularity === 'week' ? 'week' : granularity;
  const nowDt = DateTime.fromJSDate(now, { zone: tz });
  const out: Interval[] = [];
  let cursor = periodStart.startOf(unit);
  while (cursor < periodEnd) {
    const next = cursor.plus({ [`${unit}s`]: 1 });
    const start = cursor < periodStart ? periodStart : cursor;
    const end = next > periodEnd ? periodEnd : next;
    out.push({
      start:
        granularity === 'hour'
          ? (cursor.toFormat("yyyy-MM-dd'T'HH:00") as string)
          : (cursor.toISODate() as string),
      startUtc: start.toJSDate(),
      endUtc: end.toJSDate(),
      partial: start > cursor || end < next || next > nowDt,
    });
    cursor = next;
  }
  return out;
}

export type LifecycleEventType = 'churned' | 'returned';

/**
 * Восстанавливает события оттока и возврата по датам активности (AN-03).
 * Пользователь становится `churned` в дату D, если последняя активность была в D − N
 * и после неё до D активности не было; активность после ухода даёт `returned`.
 * Дата регистрации считается первой активностью.
 */
export function lifecycleTransitions(
  registeredDate: string,
  activeDates: readonly string[],
  thresholdDays: number,
  today: string,
): { type: LifecycleEventType; date: string }[] {
  const events: { type: LifecycleEventType; date: string }[] = [];
  const dates = [...new Set(activeDates)].filter((d) => d >= registeredDate).sort();
  let last = registeredDate;
  for (const d of dates) {
    if (d <= last) continue;
    if (diffDays(last, d) > thresholdDays) {
      events.push({ type: 'churned', date: addDays(last, thresholdDays) });
      events.push({ type: 'returned', date: d });
    }
    last = d;
  }
  const churnDate = addDays(last, thresholdDays);
  if (churnDate <= today) events.push({ type: 'churned', date: churnDate });
  return events;
}

export interface CohortMember {
  registeredDate: string;
  activeDates: ReadonlySet<string>;
  /** Дата удаления аккаунта: после неё пользователь считается неактивным (AN-06). */
  deletedDate: string | null;
}

export interface RetentionCell {
  day: number;
  value_pct: number | null;
  users: number | null;
  reason?: 'day_not_reached';
}

/**
 * Ячейки удержания когорты (AN-06). classic — активен ровно в день N после регистрации;
 * rolling — в день N или позже. День N «наступил», если он полностью прошёл (< today)
 * для каждого пользователя когорты; иначе ячейка пустая, а не 0%.
 */
export function retentionCells(
  members: readonly CohortMember[],
  days: readonly number[],
  mode: 'classic' | 'rolling',
  today: string,
): RetentionCell[] {
  return days.map((day) => {
    if (members.length === 0) return { day, value_pct: null, users: null };
    const reached = members.every((m) => addDays(m.registeredDate, day) < today);
    if (!reached) return { day, value_pct: null, users: null, reason: 'day_not_reached' };
    const retained = members.filter((m) => {
      const target = addDays(m.registeredDate, day);
      const alive = (d: string) => m.deletedDate === null || d < m.deletedDate;
      if (mode === 'classic') return m.activeDates.has(target) && alive(target);
      for (const d of m.activeDates) if (d >= target && alive(d)) return true;
      return false;
    }).length;
    return { day, value_pct: Math.round((retained / members.length) * 1000) / 10, users: retained };
  });
}

/** Начало когорты (неделя с понедельника или месяц) для даты регистрации. */
export function cohortStart(date: string, cohort: 'week' | 'month'): string {
  return DateTime.fromISO(date, { zone: 'UTC' }).startOf(cohort).toISODate() as string;
}
