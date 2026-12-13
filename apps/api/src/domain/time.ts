import { DateTime } from 'luxon';

/** Часовой пояс рейтинга и отчётов по умолчанию (ТЗ US-07, AS-01). */
export const MOSCOW_TZ = 'Europe/Moscow';

/** Календарная дата (YYYY-MM-DD) момента `instant` в часовом поясе `tz`. */
export function localDate(instant: Date, tz: string): string {
  return DateTime.fromJSDate(instant, { zone: tz }).toISODate() as string;
}

/** Сдвигает дату YYYY-MM-DD на `days` дней. */
export function addDays(date: string, days: number): string {
  return DateTime.fromISO(date, { zone: 'UTC' }).plus({ days }).toISODate() as string;
}

/** Число дней от `from` до `to` (обе — YYYY-MM-DD). */
export function diffDays(from: string, to: string): number {
  const a = DateTime.fromISO(from, { zone: 'UTC' });
  const b = DateTime.fromISO(to, { zone: 'UTC' });
  return Math.round(b.diff(a, 'days').days);
}

/** Начало локальных суток даты `date` в поясе `tz` как UTC-момент. */
export function startOfLocalDay(date: string, tz: string): Date {
  return DateTime.fromISO(date, { zone: tz }).startOf('day').toJSDate();
}

/** Список дат от `from` до `to` включительно. */
export function dateRange(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

export function toIso(date: Date): string {
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z');
}
