import type { OverviewMetric } from '@english-bot/api-contract/client';

const nf = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });

export function formatNumber(value: number | null | undefined, dash = '—'): string {
  return value === null || value === undefined ? dash : nf.format(value);
}

/** Доля 0..1 → проценты. */
export function formatShare(value: number | null | undefined, dash = '—'): string {
  return value === null || value === undefined ? dash : `${nf.format(value * 100)}%`;
}

/** Секунды → «12 мин 5 с». */
export function formatDuration(seconds: number | null | undefined, dash = '—'): string {
  if (seconds === null || seconds === undefined) return dash;
  const s = Math.round(seconds);
  if (s < 60) return `${s} с`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} мин ${s % 60} с`;
  return `${Math.floor(m / 60)} ч ${m % 60} мин`;
}

/** Метрики, рост которых — плохо: показываются красным (ADM-07). */
export const BAD_WHEN_UP: ReadonlySet<OverviewMetric> = new Set([
  'churned_users',
  'churn_rate',
  'bot_blocked_users',
]);

export type Trend = 'good' | 'bad' | 'neutral';

export function trendOf(metric: OverviewMetric, changePct: number | null): Trend {
  if (changePct === null || changePct === 0) return 'neutral';
  const up = changePct > 0;
  return up === BAD_WHEN_UP.has(metric) ? 'bad' : 'good';
}

/** Изменение в процентах; при предыдущем значении 0 сервер присылает null → «—». */
export function formatChange(changePct: number | null, dash = '—'): string {
  if (changePct === null) return dash;
  const sign = changePct > 0 ? '+' : '';
  return `${sign}${nf.format(changePct)}%`;
}

export function formatMetric(metric: OverviewMetric, value: number | null): string {
  if (metric === 'churn_rate') return formatShare(value);
  if (metric === 'avg_time_per_user_s') return formatDuration(value);
  return formatNumber(value);
}

export function formatDateTime(iso: string | null, timezone: string): string {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('ru-RU', {
      timeZone: timezone,
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

/** Метка точки ряда: час, день, неделя, месяц или год. */
export function formatBucket(start: string, granularity: string): string {
  const date = start.slice(0, 10);
  const [y, m, d] = date.split('-');
  switch (granularity) {
    case 'hour':
      return `${d}.${m} ${start.slice(11, 13)}:00`;
    case 'month':
      return `${m}.${y}`;
    case 'year':
      return y ?? date;
    default:
      return `${d}.${m}`;
  }
}
