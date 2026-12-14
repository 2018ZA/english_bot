import {
  ACQUISITION_SOURCES,
  type FlowResponse,
  type Granularity,
  type Paginated,
  type ReferralLink,
  type RetentionResponse,
  type SourcesReportResponse,
} from '@english-bot/api-contract/client';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client';
import { ExportButton } from '../components/ExportButton';
import { PeriodFilter } from '../components/Filters';
import { FlowChart, seqColor } from '../components/charts/Charts';
import { Card, Hint, QueryState, Segmented, TableScroll, inputClass } from '../components/ui';
import { useFilters } from '../lib/filters';
import { formatBucket, formatNumber, formatShare } from '../lib/format';

const GRANULARITIES: Granularity[] = ['day', 'week', 'month', 'year'];

/** Пользователи и когорты (ADM-09): движение аудитории, источники, удержание. */
export default function UsersPage() {
  const { t } = useTranslation();
  const { filters, setFilters, today, params, setParam, timezone } = useFilters();
  const period = { from: filters.from, to: filters.to };
  const flowQuery = { ...period, granularity: filters.granularity };
  const cohort = params.get('cohort') === 'month' ? 'month' : 'week';
  const mode = params.get('mode') === 'rolling' ? 'rolling' : 'classic';
  const sourceParam = params.get('source');
  const source =
    sourceParam && (ACQUISITION_SOURCES as readonly string[]).includes(sourceParam)
      ? sourceParam
      : undefined;
  const linkId = Number(params.get('link')) > 0 ? Number(params.get('link')) : undefined;
  const retentionQuery = { ...period, cohort, mode, source, referral_link_id: linkId };

  const flow = useQuery({
    queryKey: ['admin', 'flow', flowQuery],
    queryFn: () => api.get<FlowResponse>('/admin/users/flow', flowQuery),
  });
  const sources = useQuery({
    queryKey: ['admin', 'sources', period],
    queryFn: () => api.get<SourcesReportResponse>('/admin/users/sources', period),
  });
  const retention = useQuery({
    queryKey: ['admin', 'retention', retentionQuery],
    queryFn: () => api.get<RetentionResponse>('/admin/retention', retentionQuery),
  });
  const links = useQuery({
    queryKey: ['admin', 'links-options'],
    queryFn: () =>
      api.get<Paginated<ReferralLink>>('/admin/referral-links', {
        page_size: 100,
        include_archived: true,
        sort: 'name',
        order: 'asc',
      }),
    staleTime: 5 * 60_000,
  });

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">{t('nav.users')}</h1>
        <span className="text-xs text-muted">{t('common.timezone', { tz: timezone })}</span>
      </header>
      <PeriodFilter
        filters={filters}
        today={today}
        onChange={setFilters}
        granularities={GRANULARITIES}
      />

      <Card
        title={t('users.flow')}
        actions={<ExportButton report="users-flow" query={flowQuery} />}
      >
        <QueryState
          isPending={flow.isPending}
          error={flow.error}
          isEmpty={flow.data?.series.length === 0}
          onRetry={() => void flow.refetch()}
        >
          {flow.data && (
            <FlowChart
              testId="flow-chart"
              ariaLabel={t('users.flow')}
              names={{
                new: t('users.new'),
                returned: t('users.returned'),
                churned: t('users.churned'),
                net: t('users.net'),
              }}
              points={flow.data.series.map((p) => ({
                ...p,
                label: `${formatBucket(p.start, flow.data.granularity)}${p.partial ? ` (${t('common.partial')})` : ''}`,
              }))}
            />
          )}
        </QueryState>
      </Card>

      <Card
        title={t('users.sources')}
        actions={<ExportButton report="users-sources" query={period} />}
      >
        <QueryState isPending={sources.isPending} error={sources.error} height="h-24">
          {sources.data && (
            <div className="grid gap-4 lg:grid-cols-2" data-testid="sources">
              <div>
                <p className="mb-2 text-sm text-muted">
                  {t('users.total_new', { count: sources.data.total_new })}
                </p>
                <ul className="space-y-2">
                  {sources.data.by_source.map((s) => {
                    const share = sources.data.total_new > 0 ? s.users / sources.data.total_new : 0;
                    return (
                      <li
                        key={s.source}
                        className="grid grid-cols-[150px_1fr_auto] items-center gap-2 text-sm"
                      >
                        <span>{t(`sources.${s.source}`)}</span>
                        <span className="h-3 rounded-r bg-bg">
                          <span
                            className="block h-3 rounded-r bg-[var(--series-1)]"
                            style={{ width: `${share * 100}%` }}
                          />
                        </span>
                        <span className="tabular-nums">
                          {formatNumber(s.users)}{' '}
                          <span className="text-xs text-muted">{formatShare(share)}</span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
              <div>
                <p className="mb-2 text-sm text-muted">{t('users.top_links')}</p>
                {sources.data.top_links.length === 0 ? (
                  <p className="text-sm text-muted">{t('common.empty')}</p>
                ) : (
                  <ol className="space-y-1 text-sm">
                    {sources.data.top_links.map((l) => (
                      <li key={l.referral_link_id} className="flex justify-between gap-2">
                        <span className="truncate">{l.name}</span>
                        <span className="tabular-nums">{formatNumber(l.users)}</span>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            </div>
          )}
        </QueryState>
      </Card>

      <Card
        title={t('users.retention')}
        actions={<ExportButton report="retention" query={retentionQuery} />}
      >
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Segmented
            label={t('users.cohort')}
            value={cohort}
            onChange={(v) => setParam('cohort', v === 'week' ? null : v)}
            options={[
              { value: 'week', label: t('users.cohort_week') },
              { value: 'month', label: t('users.cohort_month') },
            ]}
          />
          <span className="flex items-center">
            <Segmented
              label={t('users.mode_classic')}
              value={mode}
              onChange={(v) => setParam('mode', v === 'classic' ? null : v)}
              options={[
                { value: 'classic', label: t('users.mode_classic') },
                { value: 'rolling', label: t('users.mode_rolling') },
              ]}
            />
            <Hint text={t(`definitions.${mode}`)} />
          </span>
          <select
            aria-label={t('users.source')}
            className={`${inputClass} w-auto`}
            value={source ?? ''}
            onChange={(e) => setParam('source', e.target.value)}
            data-testid="retention-source"
          >
            <option value="">
              {t('users.source')}: {t('common.all')}
            </option>
            {ACQUISITION_SOURCES.map((s) => (
              <option key={s} value={s}>
                {t(`sources.${s}`)}
              </option>
            ))}
          </select>
          <select
            aria-label={t('users.link')}
            className={`${inputClass} w-auto max-w-64`}
            value={linkId ?? ''}
            onChange={(e) => setParam('link', e.target.value)}
          >
            <option value="">
              {t('users.link')}: {t('common.all')}
            </option>
            {links.data?.items.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </div>
        <QueryState
          isPending={retention.isPending}
          error={retention.error}
          isEmpty={retention.data?.rows.length === 0}
          onRetry={() => void retention.refetch()}
        >
          {retention.data && <RetentionTable data={retention.data} />}
        </QueryState>
      </Card>
    </div>
  );
}

/** Когортная таблица: пустая ячейка — день ещё не наступил (не 0%), цвет — по доле. */
export function RetentionTable({ data }: { data: RetentionResponse }) {
  const { t } = useTranslation();
  return (
    <TableScroll>
      <table className="data" data-testid="retention-table">
        <thead>
          <tr>
            <th>{t('users.cohort')}</th>
            <th>{t('users.cohort_size')}</th>
            {data.days.map((d) => (
              <th key={d} className="text-center">
                {t('users.day_n', { day: d })}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.rows.map((row) => (
            <tr key={row.cohort_start}>
              <td>{row.cohort_start}</td>
              <td>{formatNumber(row.size)}</td>
              {data.days.map((d) => {
                const cell = row.cells.find((c) => c.day === d);
                const value = cell?.value_pct ?? null;
                return (
                  <td
                    key={d}
                    data-testid="retention-cell"
                    data-empty={value === null}
                    title={
                      value === null
                        ? undefined
                        : t('users.cell', {
                            pct: `${formatNumber(value)}%`,
                            users: cell?.users ?? 0,
                          })
                    }
                    className="text-center"
                    style={{
                      background: seqColor(value === null ? null : value / 100),
                      color: value !== null && value >= 50 ? '#fff' : undefined,
                    }}
                  >
                    {value === null ? '' : `${formatNumber(value)}%`}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </TableScroll>
  );
}
