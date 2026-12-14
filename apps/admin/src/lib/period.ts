import type { Granularity } from '@english-bot/api-contract/client';

export const PRESETS = ['today', '7d', '30d', '90d', 'year'] as const;
export type Preset = (typeof PRESETS)[number];

export interface Filters {
  from: string;
  to: string;
  granularity: Granularity;
  preset: Preset | 'custom';
}

/** Часовые отчёты строятся только для периода не длиннее 31 дня (ADM-02). */
export const HOUR_MAX_DAYS = 31;
const DAY_MS = 86_400_000;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const GRANULARITIES: Granularity[] = ['hour', 'day', 'week', 'month', 'year'];

/** Сегодняшняя дата (YYYY-MM-DD) в часовом поясе отчётов. */
export function todayIn(timezone: string, now: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Длина периода в днях, включая обе границы. */
export function periodDays(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS) + 1;
}

export function presetRange(preset: Preset, today: string): { from: string; to: string } {
  const back = { today: 0, '7d': 6, '30d': 29, '90d': 89, year: 364 }[preset];
  return { from: addDays(today, -back), to: today };
}

export function hourAllowed(from: string, to: string): boolean {
  return periodDays(from, to) <= HOUR_MAX_DAYS;
}

/**
 * Фильтры из query-параметров URL; по умолчанию «30 дней, по дням» (ADM-02). Некорректные
 * значения заменяются умолчаниями, `hour` при длинном периоде — на `day`.
 */
export function parseFilters(
  params: URLSearchParams,
  today: string,
  options: { allowHour?: boolean } = {},
): Filters {
  const preset = params.get('preset');
  let from = params.get('from') ?? '';
  let to = params.get('to') ?? '';
  let resolvedPreset: Filters['preset'] = 'custom';
  if (preset && (PRESETS as readonly string[]).includes(preset)) {
    ({ from, to } = presetRange(preset as Preset, today));
    resolvedPreset = preset as Preset;
  } else if (
    !ISO_DATE.test(from) ||
    !ISO_DATE.test(to) ||
    from > to ||
    Number.isNaN(Date.parse(from)) ||
    Number.isNaN(Date.parse(to))
  ) {
    ({ from, to } = presetRange('30d', today));
    resolvedPreset = '30d';
  }
  let granularity = (params.get('granularity') ?? 'day') as Granularity;
  if (!GRANULARITIES.includes(granularity)) granularity = 'day';
  if (granularity === 'hour' && (!options.allowHour || !hourAllowed(from, to))) granularity = 'day';
  return { from, to, granularity, preset: resolvedPreset };
}

/** Фильтры → query-параметры: пресет хранится именем, чтобы ссылка «30 дней» не устаревала. */
export function filtersToParams(filters: Filters, base?: URLSearchParams): URLSearchParams {
  const params = new URLSearchParams(base);
  for (const key of ['preset', 'from', 'to', 'granularity']) params.delete(key);
  if (filters.preset === 'custom') {
    params.set('from', filters.from);
    params.set('to', filters.to);
  } else params.set('preset', filters.preset);
  params.set('granularity', filters.granularity);
  return params;
}
