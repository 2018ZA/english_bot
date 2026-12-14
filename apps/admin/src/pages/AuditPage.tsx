import type { AuditLogEntry, Paginated } from '@english-bot/api-contract/client';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { api } from '../api/client';
import { useReportTimezone } from '../api/queries';
import { Button, Card, QueryState, TableScroll, inputClass } from '../components/ui';
import { formatDateTime } from '../lib/format';

const PAGE_SIZE = 50;
/** Действия, которые пишет сервер (ADM-01, ADM-03, ADM-05, ADM-06, AN-08). */
export const AUDIT_ACTIONS = [
  'login',
  'login_denied',
  'settings_updated',
  'referral_link_created',
  'referral_link_updated',
  'content_import',
  'export',
] as const;

/** Журнал действий админов (ADM-06): новые сверху, фильтры в URL. */
export default function AuditPage() {
  const { t } = useTranslation();
  const tz = useReportTimezone();
  const [params, setParams] = useSearchParams();
  const action = params.get('action') ?? '';
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  const adminId = params.get('admin_id') ?? '';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const query = {
    action: action || undefined,
    from: from || undefined,
    to: to || undefined,
    admin_id: Number(adminId) > 0 ? Number(adminId) : undefined,
    page,
    page_size: PAGE_SIZE,
  };
  const log = useQuery({
    queryKey: ['admin', 'audit', query],
    queryFn: () => api.get<Paginated<AuditLogEntry>>('/admin/audit-log', query),
    placeholderData: (prev) => prev,
  });
  const set = (key: string, value: string) => {
    const p = new URLSearchParams(params);
    if (value) p.set(key, value);
    else p.delete(key);
    if (key !== 'page') p.delete('page');
    setParams(p, { replace: true });
  };
  const pages = log.data ? Math.max(1, Math.ceil(log.data.total / log.data.page_size)) : 1;

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">{t('nav.audit')}</h1>
      <div className="flex flex-wrap gap-2">
        <select
          aria-label={t('audit.action')}
          className={`${inputClass} w-auto`}
          value={action}
          onChange={(e) => set('action', e.target.value)}
          data-testid="audit-action"
        >
          <option value="">
            {t('audit.action')}: {t('common.all')}
          </option>
          {AUDIT_ACTIONS.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
        <input
          type="date"
          aria-label={t('period.from')}
          className={`${inputClass} w-auto`}
          value={from}
          onChange={(e) => set('from', e.target.value)}
        />
        <input
          type="date"
          aria-label={t('period.to')}
          className={`${inputClass} w-auto`}
          value={to}
          onChange={(e) => set('to', e.target.value)}
        />
        <input
          type="number"
          min={1}
          aria-label={t('audit.admin_id')}
          placeholder={t('audit.admin_id')}
          className={`${inputClass} w-32`}
          value={adminId}
          onChange={(e) => set('admin_id', e.target.value)}
        />
      </div>
      <Card>
        <QueryState
          isPending={log.isPending}
          error={log.error}
          isEmpty={log.data?.items.length === 0}
          onRetry={() => void log.refetch()}
        >
          {log.data && (
            <>
              <TableScroll>
                <table className="data" data-testid="audit-table">
                  <thead>
                    <tr>
                      <th>{t('audit.time')}</th>
                      <th>{t('audit.admin')}</th>
                      <th>{t('audit.action')}</th>
                      <th>{t('audit.target')}</th>
                      <th>{t('audit.payload')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {log.data.items.map((e) => (
                      <tr key={e.id}>
                        <td>{formatDateTime(e.created_at, tz)}</td>
                        <td>
                          {e.admin_nickname ??
                            (e.admin_user_id === null ? t('common.dash') : `#${e.admin_user_id}`)}
                        </td>
                        <td className="font-mono text-xs">{e.action}</td>
                        <td>
                          {e.target_type
                            ? `${e.target_type}${e.target_id ? ` #${e.target_id}` : ''}`
                            : t('common.dash')}
                        </td>
                        <td className="max-w-md">
                          <pre className="max-h-32 overflow-auto whitespace-pre-wrap break-all text-xs">
                            {e.payload === null ? '' : JSON.stringify(e.payload, null, 1)}
                          </pre>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableScroll>
              <div className="mt-3 flex items-center justify-end gap-2 text-sm">
                <Button disabled={page <= 1} onClick={() => set('page', String(page - 1))}>
                  {t('common.prev_page')}
                </Button>
                <span className="text-muted">{t('common.page', { page, pages })}</span>
                <Button disabled={page >= pages} onClick={() => set('page', String(page + 1))}>
                  {t('common.next_page')}
                </Button>
              </div>
            </>
          )}
        </QueryState>
      </Card>
    </div>
  );
}
