import {
  REFERRAL_CHANNELS,
  REFERRAL_SORT_FIELDS,
  REFERRAL_STATUSES,
  type CreateReferralLinkRequest,
  type Paginated,
  type ReferralLink,
} from '@english-bot/api-contract/client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { ApiError, api } from '../api/client';
import { ExportButton } from '../components/ExportButton';
import {
  Button,
  Card,
  Field,
  Modal,
  QueryState,
  TableScroll,
  inputClass,
  toast,
} from '../components/ui';
import { errorMessage } from '../i18n';
import { formatNumber, formatShare } from '../lib/format';

type SortField = (typeof REFERRAL_SORT_FIELDS)[number];
const PAGE_SIZE = 20;
const COLUMNS: SortField[] = [
  'name',
  'channel',
  'code',
  'status',
  'opens',
  'unique_users',
  'new_users',
  'activated',
  'retention_d7',
  'created_at',
];

/** Реферальные ссылки (ADM-04): список с фильтрами в URL, создание, переход в карточку. */
export default function LinksPage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const [creating, setCreating] = useState(false);
  const q = params.get('q') ?? '';
  const status = params.get('status') ?? '';
  const channel = params.get('channel') ?? '';
  const sort = (REFERRAL_SORT_FIELDS as readonly string[]).includes(params.get('sort') ?? '')
    ? (params.get('sort') as SortField)
    : 'created_at';
  const order = params.get('order') === 'asc' ? 'asc' : 'desc';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const query = {
    q: q.trim() || undefined,
    status: status || undefined,
    channel: channel || undefined,
    include_archived: status === 'archived' ? true : undefined,
    sort,
    order,
    page,
    page_size: PAGE_SIZE,
  };
  const list = useQuery({
    queryKey: ['admin', 'links', query],
    queryFn: () => api.get<Paginated<ReferralLink>>('/admin/referral-links', query),
    placeholderData: (prev) => prev,
  });
  const set = (key: string, value: string | null) => {
    const p = new URLSearchParams(params);
    if (value) p.set(key, value);
    else p.delete(key);
    if (key !== 'page') p.delete('page');
    setParams(p, { replace: true });
  };
  const toggleSort = (field: SortField) => {
    const p = new URLSearchParams(params);
    p.set('sort', field);
    p.set('order', sort === field && order === 'desc' ? 'asc' : 'desc');
    setParams(p, { replace: true });
  };
  const pages = list.data ? Math.max(1, Math.ceil(list.data.total / list.data.page_size)) : 1;

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">{t('nav.links')}</h1>
        <div className="flex gap-2">
          <ExportButton
            report="referral-links"
            query={{
              q: query.q,
              status: query.status,
              channel: query.channel,
              include_archived: query.include_archived,
              sort,
              order,
            }}
          />
          <Button variant="primary" onClick={() => setCreating(true)} testId="create-link">
            {t('links.create')}
          </Button>
        </div>
      </header>
      <div className="flex flex-wrap gap-2">
        <input
          type="search"
          aria-label={t('common.search')}
          placeholder={t('common.search')}
          defaultValue={q}
          onChange={(e) => set('q', e.target.value)}
          className={`${inputClass} w-56`}
          data-testid="links-search"
        />
        <select
          aria-label={t('links.status')}
          value={status}
          onChange={(e) => set('status', e.target.value)}
          className={`${inputClass} w-auto`}
          data-testid="links-status"
        >
          <option value="">
            {t('links.status')}: {t('common.all')}
          </option>
          {REFERRAL_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s === 'archived' ? t('links.archive_filter') : t(`statuses.${s}`)}
            </option>
          ))}
        </select>
        <select
          aria-label={t('links.channel')}
          value={channel}
          onChange={(e) => set('channel', e.target.value)}
          className={`${inputClass} w-auto`}
        >
          <option value="">
            {t('links.channel')}: {t('common.all')}
          </option>
          {REFERRAL_CHANNELS.map((c) => (
            <option key={c} value={c}>
              {t(`channels.${c}`)}
            </option>
          ))}
        </select>
      </div>
      <Card>
        <QueryState
          isPending={list.isPending}
          error={list.error}
          isEmpty={list.data?.items.length === 0}
          onRetry={() => void list.refetch()}
        >
          {list.data && (
            <>
              <TableScroll>
                <table className="data" data-testid="links-table">
                  <thead>
                    <tr>
                      {COLUMNS.map((c) => (
                        <th
                          key={c}
                          aria-sort={
                            sort === c ? (order === 'asc' ? 'ascending' : 'descending') : undefined
                          }
                        >
                          <button
                            type="button"
                            onClick={() => toggleSort(c)}
                            className="hover:text-text"
                          >
                            {t(`links.${c}`)}
                            {sort === c ? (order === 'asc' ? ' ↑' : ' ↓') : ''}
                          </button>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {list.data.items.map((l) => (
                      <tr key={l.id} data-testid="link-row">
                        <td className="max-w-64 truncate">
                          <Link to={`/links/${l.id}`} className="text-brand hover:underline">
                            {l.name}
                          </Link>
                        </td>
                        <td>{t(`channels.${l.channel}`)}</td>
                        <td className="font-mono text-xs">{l.code}</td>
                        <td>{t(`statuses.${l.status}`)}</td>
                        <td>{formatNumber(l.stats.opens)}</td>
                        <td>{formatNumber(l.stats.unique_users)}</td>
                        <td>{formatNumber(l.stats.new_users)}</td>
                        <td>{formatNumber(l.stats.activated)}</td>
                        <td>{formatShare(l.stats.retention_d7)}</td>
                        <td>{l.created_at.slice(0, 10)}</td>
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
      <Modal open={creating} title={t('links.create')} onClose={() => setCreating(false)}>
        <CreateLinkForm onCancel={() => setCreating(false)} />
      </Modal>
    </div>
  );
}

/** Форма создания: ошибки кода — под полем «Код», форма не сбрасывается (ADM-04). */
export function CreateLinkForm({ onCancel }: { onCancel: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [form, setForm] = useState<CreateReferralLinkRequest>({
    name: '',
    channel: 'telegram_channel',
    code: '',
    comment: '',
  });
  const [codeError, setCodeError] = useState<string | null>(null);
  const create = useMutation({
    mutationFn: (body: CreateReferralLinkRequest) =>
      api.post<ReferralLink>('/admin/referral-links', body),
    onSuccess: (link) => {
      void qc.invalidateQueries({ queryKey: ['admin', 'links'] });
      void qc.invalidateQueries({ queryKey: ['admin', 'links-options'] });
      navigate(`/links/${link.id}`);
    },
    onError: (error) => {
      if (
        error instanceof ApiError &&
        (error.code === 'REFERRAL_CODE_TAKEN' || error.code === 'REFERRAL_CODE_INVALID')
      )
        setCodeError(errorMessage(error));
      else toast(errorMessage(error));
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setCodeError(null);
    create.mutate({
      name: form.name.trim(),
      channel: form.channel,
      ...(form.code?.trim() ? { code: form.code.trim() } : {}),
      ...(form.comment?.trim() ? { comment: form.comment.trim() } : {}),
    });
  };
  return (
    <form className="space-y-3" onSubmit={submit} data-testid="create-link-form">
      <Field label={t('links.name')} htmlFor="link-name">
        <input
          id="link-name"
          required
          maxLength={100}
          className={inputClass}
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
        />
      </Field>
      <Field label={t('links.channel')} htmlFor="link-channel">
        <select
          id="link-channel"
          className={inputClass}
          value={form.channel}
          onChange={(e) =>
            setForm({ ...form, channel: e.target.value as CreateReferralLinkRequest['channel'] })
          }
        >
          {REFERRAL_CHANNELS.map((c) => (
            <option key={c} value={c}>
              {t(`channels.${c}`)}
            </option>
          ))}
        </select>
      </Field>
      <Field
        label={t('links.code')}
        htmlFor="link-code"
        hint={t('links.code_hint')}
        error={codeError}
      >
        <input
          id="link-code"
          maxLength={12}
          className={inputClass}
          value={form.code ?? ''}
          aria-invalid={codeError !== null}
          onChange={(e) => {
            setForm({ ...form, code: e.target.value });
            setCodeError(null);
          }}
        />
      </Field>
      <Field label={t('links.comment')} htmlFor="link-comment">
        <textarea
          id="link-comment"
          maxLength={500}
          rows={2}
          className={`${inputClass} py-2`}
          value={form.comment ?? ''}
          onChange={(e) => setForm({ ...form, comment: e.target.value })}
        />
      </Field>
      <div className="flex justify-end gap-2">
        <Button onClick={onCancel}>{t('common.cancel')}</Button>
        <Button
          type="submit"
          variant="primary"
          disabled={!form.name.trim() || create.isPending}
          testId="create-link-submit"
        >
          {t('links.create')}
        </Button>
      </div>
    </form>
  );
}
