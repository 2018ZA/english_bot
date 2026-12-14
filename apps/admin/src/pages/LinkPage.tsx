import type {
  ReferralLink,
  ReferralLinkStatsResponse,
  ReferralStatus,
} from '@english-bot/api-contract/client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { api, saveBlob } from '../api/client';
import { ExportButton } from '../components/ExportButton';
import { PeriodFilter } from '../components/Filters';
import { Funnel, LineChart } from '../components/charts/Charts';
import { Button, Card, Modal, QueryState, toast } from '../components/ui';
import { errorMessage } from '../i18n';
import { useFilters } from '../lib/filters';
import { formatBucket, formatNumber, formatShare } from '../lib/format';

/** Карточка ссылки (ADM-04): метрики AN-07 за период, график по дням, воронка, статус. */
export default function LinkPage() {
  const { t } = useTranslation();
  const id = Number(useParams().id);
  const qc = useQueryClient();
  const { filters, setFilters, today } = useFilters();
  const period = { from: filters.from, to: filters.to };
  const [confirmArchive, setConfirmArchive] = useState(false);

  const link = useQuery({
    queryKey: ['admin', 'link', id],
    queryFn: () => api.get<ReferralLink>(`/admin/referral-links/${id}`),
  });
  const stats = useQuery({
    queryKey: ['admin', 'link-stats', id, period],
    queryFn: () => api.get<ReferralLinkStatsResponse>(`/admin/referral-links/${id}/stats`, period),
  });
  const update = useMutation({
    mutationFn: (status: ReferralStatus) =>
      api.patch<ReferralLink>(`/admin/referral-links/${id}`, { status }),
    onSuccess: (updated) => {
      qc.setQueryData(['admin', 'link', id], updated);
      void qc.invalidateQueries({ queryKey: ['admin', 'links'] });
      setConfirmArchive(false);
    },
    onError: (error) => toast(errorMessage(error)),
  });

  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      toast(t('links.copied'));
    } catch {
      window.prompt(t('links.copy'), url);
    }
  };
  const downloadQr = async (l: ReferralLink) => {
    try {
      const { blob } = await api.download(`/admin/referral-links/${l.id}/qr.png`);
      saveBlob(blob, `qr_${l.code}.png`);
    } catch (error) {
      toast(errorMessage(error));
    }
  };

  const l = link.data;
  const s = stats.data;
  return (
    <div className="space-y-4">
      <Link to="/links" className="text-sm text-brand hover:underline">
        ← {t('links.back')}
      </Link>
      <QueryState
        isPending={link.isPending}
        error={link.error}
        height="h-24"
        onRetry={() => void link.refetch()}
      >
        {l && (
          <Card
            title={<span data-testid="link-name">{l.name}</span>}
            actions={
              <>
                <Button onClick={() => void copy(l.url)} testId="copy-link">
                  {t('links.copy')}
                </Button>
                <Button onClick={() => void downloadQr(l)}>{t('links.qr')}</Button>
                {l.status === 'active' && (
                  <Button
                    onClick={() => update.mutate('paused')}
                    disabled={update.isPending}
                    testId="pause-link"
                  >
                    {t('links.pause')}
                  </Button>
                )}
                {l.status === 'paused' && (
                  <Button
                    onClick={() => update.mutate('active')}
                    disabled={update.isPending}
                    testId="resume-link"
                  >
                    {t('links.resume')}
                  </Button>
                )}
                {l.status !== 'archived' && (
                  <Button
                    variant="danger"
                    onClick={() => setConfirmArchive(true)}
                    testId="archive-link"
                  >
                    {t('links.archive')}
                  </Button>
                )}
              </>
            }
          >
            <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
              <dt className="text-muted">{t('links.status')}</dt>
              <dd data-testid="link-status">{t(`statuses.${l.status}`)}</dd>
              <dt className="text-muted">{t('links.channel')}</dt>
              <dd>{t(`channels.${l.channel}`)}</dd>
              <dt className="text-muted">{t('links.code')}</dt>
              <dd className="font-mono">{l.code}</dd>
              <dt className="text-muted">URL</dt>
              <dd className="break-all font-mono text-xs">{l.url}</dd>
              {l.comment && (
                <>
                  <dt className="text-muted">{t('links.comment')}</dt>
                  <dd>{l.comment}</dd>
                </>
              )}
            </dl>
          </Card>
        )}
      </QueryState>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <PeriodFilter filters={filters} today={today} onChange={setFilters} />
        <ExportButton report="referral-link-stats" query={{ ...period, referral_link_id: id }} />
      </div>
      <QueryState
        isPending={stats.isPending}
        error={stats.error}
        onRetry={() => void stats.refetch()}
      >
        {s && (
          <>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-5" data-testid="link-metrics">
              {(
                [
                  ['opens', formatNumber(s.metrics.opens)],
                  ['unique_users', formatNumber(s.metrics.unique_users)],
                  ['new_users', formatNumber(s.metrics.new_users)],
                  ['activated', formatNumber(s.metrics.activated)],
                  ['retention_d7', formatShare(s.metrics.retention_d7)],
                ] as const
              ).map(([key, value]) => (
                <div key={key} className="rounded-card border border-line bg-panel p-3">
                  <p className="text-xs text-muted">{t(`links.${key}`)}</p>
                  <p
                    className="text-xl font-semibold tabular-nums"
                    data-testid={`link-metric-${key}`}
                  >
                    {value}
                  </p>
                </div>
              ))}
            </div>
            {s.metrics.new_users_inactive_link > 0 && (
              <p className="text-xs text-muted">
                {t('links.new_inactive', { count: s.metrics.new_users_inactive_link })}
              </p>
            )}
            <div className="grid gap-4 xl:grid-cols-2">
              <Card title={t('links.daily')}>
                <LineChart
                  ariaLabel={t('links.daily')}
                  labels={s.daily_series.map((p) => formatBucket(p.date, 'day'))}
                  series={[
                    {
                      key: 'opens',
                      label: t('links.opens'),
                      color: 'var(--series-1)',
                      values: s.daily_series.map((p) => p.opens),
                    },
                    {
                      key: 'new',
                      label: t('links.new_users'),
                      color: 'var(--series-2)',
                      values: s.daily_series.map((p) => p.new_users),
                    },
                  ]}
                />
              </Card>
              <Card title={t('links.funnel')}>
                <Funnel
                  testId="funnel"
                  steps={s.funnel.map((f) => ({
                    label: t(`funnel.${f.step}`),
                    count: f.count,
                    conversion:
                      f.conversion_from_prev === null ? null : formatShare(f.conversion_from_prev),
                  }))}
                />
              </Card>
            </div>
          </>
        )}
      </QueryState>

      <Modal
        open={confirmArchive}
        title={t('links.archive')}
        onClose={() => setConfirmArchive(false)}
      >
        <p className="mb-4 text-sm">{t('links.archive_confirm')}</p>
        <div className="flex justify-end gap-2">
          <Button onClick={() => setConfirmArchive(false)}>{t('common.cancel')}</Button>
          <Button
            variant="danger"
            onClick={() => update.mutate('archived')}
            disabled={update.isPending}
            testId="archive-confirm"
          >
            {t('common.confirm')}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
