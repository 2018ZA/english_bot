import {
  OVERVIEW_METRICS,
  type OverviewMetric,
  type OverviewResponse,
} from '@english-bot/api-contract/client';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { api } from '../api/client';
import { ExportButton } from '../components/ExportButton';
import { PeriodFilter } from '../components/Filters';
import { LineChart } from '../components/charts/Charts';
import { Card, Hint, QueryState, cx } from '../components/ui';
import { useFilters } from '../lib/filters';
import { formatBucket, formatChange, formatDateTime, formatMetric, trendOf } from '../lib/format';
import { filtersToParams } from '../lib/period';

/** Куда ведёт карточка: детальный экран с тем же периодом (ADM-07). */
const DETAIL: Record<OverviewMetric, '/activity' | '/users'> = {
  dau_avg: '/activity',
  wau: '/activity',
  mau: '/activity',
  lessons_completed: '/activity',
  avg_time_per_user_s: '/activity',
  new_users: '/users',
  churned_users: '/users',
  returned_users: '/users',
  churn_rate: '/users',
  bot_blocked_users: '/users',
  total_users: '/users',
};

/** Дашборд (ADM-07): одиннадцать карточек KPI и два графика; клиент только форматирует. */
export default function DashboardPage() {
  const { t } = useTranslation();
  const { filters, setFilters, today, timezone } = useFilters();
  const period = { from: filters.from, to: filters.to };
  const query = useQuery({
    queryKey: ['admin', 'overview', period],
    queryFn: () => api.get<OverviewResponse>('/admin/overview', period),
  });
  const data = query.data;
  const search = `?${filtersToParams({ ...filters, granularity: 'day' }).toString()}`;

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">{t('nav.dashboard')}</h1>
        <ExportButton report="overview" query={period} />
      </header>
      <PeriodFilter filters={filters} today={today} onChange={setFilters} />
      <p className="text-xs text-muted">
        {t('common.timezone', { tz: data?.timezone ?? timezone })}
        {data && (
          <>
            {' · '}
            {t('common.updated_at', { time: formatDateTime(data.data_updated_at, data.timezone) })}
            {' · '}
            {t('dashboard.vs_previous', data.previous_period)}
          </>
        )}
      </p>
      <QueryState
        isPending={query.isPending}
        error={query.error}
        onRetry={() => void query.refetch()}
        height="h-40"
      >
        {data && (
          <div
            className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4"
            data-testid="kpi-cards"
          >
            {OVERVIEW_METRICS.map((metric) => {
              const m = data.metrics[metric];
              const trend = trendOf(metric, m?.change_pct ?? null);
              return (
                <Link
                  key={metric}
                  to={`${DETAIL[metric]}${search}`}
                  data-testid={`kpi-${metric}`}
                  className="rounded-card border border-line bg-panel p-4 hover:border-brand"
                >
                  <p className="flex items-center text-sm text-muted">
                    {t(`metrics.${metric}`)}
                    <Hint text={t(`definitions.${metric}`)} />
                  </p>
                  <p className="mt-1 text-2xl font-semibold tabular-nums">
                    {formatMetric(metric, m?.value ?? null)}
                  </p>
                  <p
                    data-testid={`kpi-${metric}-change`}
                    data-trend={trend}
                    className={cx(
                      'text-sm tabular-nums',
                      trend === 'good' && 'text-good',
                      trend === 'bad' && 'text-bad',
                      trend === 'neutral' && 'text-muted',
                    )}
                  >
                    {trend === 'good' ? '▲ ' : trend === 'bad' ? '▼ ' : ''}
                    {formatChange(m?.change_pct ?? null)}
                  </p>
                </Link>
              );
            })}
          </div>
        )}
      </QueryState>
      <div className="grid gap-4 xl:grid-cols-2">
        <Card title={t('dashboard.dau_chart')}>
          <QueryState
            isPending={query.isPending}
            error={query.error}
            isEmpty={data?.dau_series.length === 0}
          >
            {data && (
              <LineChart
                ariaLabel={t('dashboard.dau_chart')}
                labels={data.dau_series.map((p) => formatBucket(p.date, 'day'))}
                series={[
                  {
                    key: 'dau',
                    label: t('metrics.active_users'),
                    color: 'var(--series-1)',
                    values: data.dau_series.map((p) => p.value),
                  },
                ]}
              />
            )}
          </QueryState>
        </Card>
        <Card title={t('dashboard.flow_chart')}>
          <QueryState
            isPending={query.isPending}
            error={query.error}
            isEmpty={data?.flow_series.length === 0}
          >
            {data && (
              <LineChart
                ariaLabel={t('dashboard.flow_chart')}
                labels={data.flow_series.map((p) => formatBucket(p.date, 'day'))}
                series={[
                  {
                    key: 'new',
                    label: t('users.new'),
                    color: 'var(--series-1)',
                    values: data.flow_series.map((p) => p.new),
                  },
                  {
                    key: 'churned',
                    label: t('users.churned'),
                    color: 'var(--series-3)',
                    values: data.flow_series.map((p) => p.churned),
                  },
                ]}
              />
            )}
          </QueryState>
        </Card>
      </div>
    </div>
  );
}
