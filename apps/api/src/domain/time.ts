import { DateTime, IANAZone } from 'luxon';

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

/**
 * Пояс годится для отчётов, если его смещение от UTC всегда кратно часу: агрегаты хранятся по
 * часам UTC (AN-02), и в поясе со смещением +5:30 час и даже день отчёта съехали бы на полчаса.
 * Проверяются смещения за прошлый, текущий и следующий годы — с учётом перехода на летнее время.
 */
export function isReportTimezone(tz: string, now = new Date()): boolean {
  if (!IANAZone.isValidZone(tz)) return false;
  const zone = IANAZone.create(tz);
  const year = now.getUTCFullYear();
  for (let y = year - 1; y <= year + 1; y++) {
    for (let m = 0; m < 12; m++) {
      for (const day of [1, 15]) {
        if (zone.offset(Date.UTC(y, m, day)) % 60 !== 0) return false;
      }
    }
  }
  return true;
}
