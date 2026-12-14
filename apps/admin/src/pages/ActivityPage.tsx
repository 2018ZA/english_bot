import {
  ACTIVITY_METRICS,
  type ActivityMetric,
  type ActivityResponse,
  type DistributionResponse,
  type Granularity,
} from '@english-bot/api-contract/client';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client';
import { ExportButton } from '../components/ExportButton';
import { PeriodFilter } from '../components/Filters';
import { BarChart, Heatmap, LineChart } from '../components/charts/Charts';
import { Card, QueryState, inputClass } from '../components/ui';
import { useFilters } from '../lib/filters';
import { formatBucket, formatDuration } from '../lib/format';

const GRANULARITIES: Granularity[] = ['hour', 'day', 'week', 'month', 'year'];
/** Скользящие WAU/MAU считаются только по дням (ADM-08). */
const DAY_ONLY: ReadonlySet<ActivityMetric> = new Set(['wau_rolling', 'mau_rolling']);
const DISTRIBUTION_METRICS = new Set(['active_users', 'lessons_completed']);

export function resolveMetric(raw: string | null, granularity: Granularity): ActivityMetric {
  const metric = (ACTIVITY_METRICS as readonly string[]).includes(raw ?? '')
    ? (raw as ActivityMetric)
    : 'active_users';
  return DAY_ONLY.has(metric) && granularity !== 'day' ? 'active_users' : metric;
}

function useDistribution(
  by: 'hour_of_day' | 'day_of_week' | 'heatmap',
  metric: string,
  period: { from: string; to: string },
) {
  return useQuery({
    queryKey: ['admin', 'distribution', by, metric, period],
    queryFn: () =>
      api.get<DistributionResponse>('/admin/activity/distribution', { ...period, by, metric }),
  });
}

/** Активность (ADM-08): ряд по гранулярности, сравнение с прошлым периодом, распределения. */
export default function ActivityPage() {
  const { t } = useTranslation();
  const { filters, setFilters, today, params, setParam, timezone } = useFilters({
    allowHour: true,
  });
  const metric = resolveMetric(params.get('metric'), filters.granularity);
  const compare = params.get('compare') === 'true';
  const period = { from: filters.from, to: filters.to };
  const seriesQuery = { ...period, metric, granularity: filters.granularity, compare };
  const distMetric = DISTRIBUTION_METRICS.has(metric) ? metric : 'active_users';

  const series = useQuery({
    queryKey: ['admin', 'activity', seriesQuery],
    queryFn: () => api.get<ActivityResponse>('/admin/activity', seriesQuery),
  });
  const byHour = useDistribution('hour_of_day', distMetric, period);
  const byDay = useDistribution('day_of_week', distMetric, period);
  const heat = useDistribution('heatmap', distMetric, period);
  const weekdays = t('weekdays', { returnObjects: true }) as string[];
  const format = metric === 'avg_time_per_user_s' ? (v: number) => formatDuration(v) : undefined;
  const s = series.data;

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">{t('nav.activity')}</h1>
        <div className="flex gap-2">
          <ExportButton report="activity" query={seriesQuery} label={t('activity.export_series')} />
          <ExportButton
            report="activity-distribution"
            query={{ ...period, by: 'heatmap', metric: distMetric }}
            label={t('activity.export_heatmap')}
          />
        </div>
      </header>
      <PeriodFilter
        filters={filters}
        today={today}
        onChange={setFilters}
        granularities={GRANULARITIES}
      />
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm">
          {t('activity.metric')}
          <select
            className={`${inputClass} w-auto`}
            value={metric}
            onChange={(e) => setParam('metric', e.target.value)}
            data-testid="metric-select"
          >
            {ACTIVITY_METRICS.map((m) => (
              <option key={m} value={m} disabled={DAY_ONLY.has(m) && filters.granularity !== 'day'}>
                {t(`metrics.${m}`)}
                {DAY_ONLY.has(m) && filters.granularity !== 'day'
                  ? ` (${t('activity.rolling_day_only')})`
                  : ''}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={compare}
            onChange={(e) => setParam('compare', e.target.checked ? 'true' : null)}
            data-testid="compare"
          />
          {t('activity.compare')}
        </label>
        <span className="text-xs text-muted">
          {t('common.timezone', { tz: s?.timezone ?? timezone })}
        </span>
      </div>

      <Card title={t(`metrics.${metric}`)}>
        <QueryState
          isPending={series.isPending}
          error={series.error}
          isEmpty={s?.series.length === 0}
          onRetry={() => void series.refetch()}
        >
          {s && (
            <LineChart
              testId="activity-chart"
              ariaLabel={t(`metrics.${metric}`)}
              format={format}
              labels={s.series.map(
                (p) =>
                  `${formatBucket(p.start, s.granularity)}${p.partial ? ` (${t('common.partial')})` : ''}`,
              )}
              series={[
                {
                  key: 'current',
                  label: t('activity.current'),
                  color: 'var(--series-1)',
                  values: s.series.map((p) => p.value),
                },
                ...(s.previous_series
                  ? [
                      {
                        key: 'previous',
                        label: t('activity.previous'),
                        color: 'var(--series-2)',
                        dashed: true,
                        values: s.previous_series.map((p) => p.value),
                      },
                    ]
                  : []),
              ]}
            />
          )}
        </QueryState>
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card title={`${t('activity.by_hour')} · ${t(`metrics.${distMetric}`)}`}>
          <QueryState isPending={byHour.isPending} error={byHour.error}>
            {byHour.data && (
              <BarChart
                testId="by-hour"
                ariaLabel={t('activity.by_hour')}
                valueLabel={t(`metrics.${distMetric}`)}
                labels={Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, '0')}:00`)}
                values={byHour.data.values as number[]}
              />
            )}
          </QueryState>
        </Card>
        <Card title={`${t('activity.by_weekday')} · ${t(`metrics.${distMetric}`)}`}>
          <QueryState isPending={byDay.isPending} error={byDay.error}>
            {byDay.data && (
              <BarChart
                testId="by-weekday"
                ariaLabel={t('activity.by_weekday')}
                valueLabel={t(`metrics.${distMetric}`)}
                labels={weekdays}
                values={byDay.data.values as number[]}
              />
            )}
          </QueryState>
        </Card>
      </div>
      <Card title={`${t('activity.heatmap')} · ${t(`metrics.${distMetric}`)}`}>
        <QueryState isPending={heat.isPending} error={heat.error}>
          {heat.data && (
            <Heatmap
              testId="heatmap"
              ariaLabel={t('activity.heatmap')}
              valueLabel={t(`metrics.${distMetric}`)}
              rowLabels={weekdays}
              matrix={heat.data.values as number[][]}
            />
          )}
        </QueryState>
      </Card>
    </div>
  );
}
