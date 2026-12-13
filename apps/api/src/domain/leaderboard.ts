import type { LeaderboardPeriod } from '@english-bot/api-contract';
import { DateTime } from 'luxon';
import { MOSCOW_TZ } from './time';

/** Начало отсчёта периода «всё время» для формулы score (BE-15). */
export const ALL_TIME_EPOCH = '2026-01-01';
const TIE_BASE = 1_000_000_000;

/**
 * Начало текущего периода рейтинга по Москве: неделя — с понедельника 00:00,
 * месяц — с 1-го числа 00:00, всё время — ALL_TIME_EPOCH.
 */
export function periodStart(period: LeaderboardPeriod, now: Date): { date: string; instant: Date } {
  const msk = DateTime.fromJSDate(now, { zone: MOSCOW_TZ });
  const start =
    period === 'week'
      ? msk.startOf('week')
      : period === 'month'
        ? msk.startOf('month')
        : DateTime.fromISO(ALL_TIME_EPOCH, { zone: MOSCOW_TZ });
  return { date: start.toISODate() as string, instant: start.toJSDate() };
}

export function leaderboardKey(period: LeaderboardPeriod, now: Date): string {
  if (period === 'all') return 'lb:all';
  const { date } = periodStart(period, now);
  return period === 'week' ? `lb:week:${date}` : `lb:month:${date.slice(0, 7)}`;
}

/**
 * Score = xp × 10^9 + (10^9 − 1 − секунд от начала периода до последнего начисления):
 * при равном XP выше тот, кто набрал его раньше. Укладывается в точность double до xp ≈ 9 млн.
 */
export function encodeScore(xp: number, lastAwardAt: Date, periodStartAt: Date): number {
  const seconds = Math.max(0, Math.floor((lastAwardAt.getTime() - periodStartAt.getTime()) / 1000));
  return xp * TIE_BASE + (TIE_BASE - 1 - Math.min(seconds, TIE_BASE - 1));
}

export function decodeXp(score: number): number {
  return Math.floor(score / TIE_BASE);
}

/** Момент последнего начисления из score (для снимков `reached_at`). */
export function decodeReachedAt(score: number, periodStartAt: Date): Date {
  const seconds = TIE_BASE - 1 - (score % TIE_BASE);
  return new Date(periodStartAt.getTime() + seconds * 1000);
}
