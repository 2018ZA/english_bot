import { useMemo } from 'react';
import { useSearchParams } from 'react-router';
import { useReportTimezone } from '../api/queries';
import { type Filters, filtersToParams, parseFilters, todayIn } from './period';

/** Фильтры экрана из URL: ссылку можно скопировать и открыть тот же отчёт (ADM-02). */
export function useFilters(options: { allowHour?: boolean } = {}) {
  const [params, setParams] = useSearchParams();
  const tz = useReportTimezone();
  const today = todayIn(tz);
  const allowHour = options.allowHour ?? false;
  const filters = useMemo(
    () => parseFilters(params, today, { allowHour }),
    [params, today, allowHour],
  );
  const setFilters = (next: Filters) => setParams(filtersToParams(next, params), { replace: true });
  const setParam = (key: string, value: string | null) => {
    const p = new URLSearchParams(params);
    if (value === null || value === '') p.delete(key);
    else p.set(key, value);
    setParams(p, { replace: true });
  };
  return { filters, setFilters, params, setParam, timezone: tz, today };
}
