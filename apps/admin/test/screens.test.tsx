import type * as ClientModule from '../src/api/client';
import {
  OVERVIEW_METRICS,
  type OverviewResponse,
  type ReferralLink,
  type RetentionResponse,
} from '@english-bot/api-contract/client';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/client';
import ContentPage from '../src/pages/ContentPage';
import DashboardPage from '../src/pages/DashboardPage';
import LinkPage from '../src/pages/LinkPage';
import LinksPage from '../src/pages/LinksPage';
import { RetentionTable } from '../src/pages/UsersPage';
import SettingsPage from '../src/pages/SettingsPage';
import { SETTINGS, apiMock, loc, renderAt, routeGet } from './helpers/render';

vi.mock('../src/api/client', async (importActual) => {
  const actual = await importActual<typeof ClientModule>();
  const { apiMock: mock } = await import('./helpers/api-mock');
  return { ...actual, api: mock };
});

beforeEach(() => {
  for (const fn of [apiMock.get, apiMock.post, apiMock.patch, apiMock.upload, apiMock.download])
    fn.mockReset();
});

const overview = (): OverviewResponse => ({
  period: { from: '2026-11-14', to: '2026-12-13' },
  previous_period: { from: '2026-10-15', to: '2026-11-13' },
  timezone: 'Europe/Moscow',
  metrics: Object.fromEntries(
    OVERVIEW_METRICS.map((m) => [
      m,
      {
        value: m === 'churn_rate' ? 0.1 : 100,
        previous: m === 'wau' ? 0 : 90,
        change_pct: m === 'wau' ? null : 11.1,
      },
    ]),
  ) as OverviewResponse['metrics'],
  dau_series: [
    { date: '2026-12-12', value: 10 },
    { date: '2026-12-13', value: 12 },
  ],
  flow_series: [{ date: '2026-12-13', new: 3, churned: 1, returned: 0 }],
  data_updated_at: '2026-12-13T09:00:00Z',
});

describe('Дашборд', () => {
  it('одиннадцать карточек со значениями ответа; рост оттока красный, «—» при нулевой базе', async () => {
    routeGet({ '/admin/overview': overview() });
    renderAt('/?preset=30d', [{ path: '/', element: <DashboardPage /> }]);
    const cards = await screen.findByTestId('kpi-cards');
    expect(within(cards).getAllByRole('link')).toHaveLength(11);
    expect(screen.getByTestId('kpi-churned_users-change')).toHaveAttribute('data-trend', 'bad');
    expect(screen.getByTestId('kpi-dau_avg-change')).toHaveAttribute('data-trend', 'good');
    expect(screen.getByTestId('kpi-wau-change')).toHaveTextContent('—');
    expect(screen.getByTestId('kpi-churn_rate')).toHaveTextContent('10%');
    expect(apiMock.get).toHaveBeenCalledWith(
      '/admin/overview',
      expect.objectContaining({ to: expect.any(String) }),
    );
  });

  it('ошибка запроса показывается в виджете с кнопкой повтора', async () => {
    routeGet({ '/admin/overview': new ApiError(500, 'INTERNAL_ERROR', 'boom') });
    renderAt('/', [{ path: '/', element: <DashboardPage /> }]);
    expect((await screen.findAllByRole('alert')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Повторить').length).toBeGreaterThan(0);
  });

  it('смена пресета пишет фильтр в URL', async () => {
    routeGet({ '/admin/overview': overview() });
    renderAt('/', [{ path: '/', element: <DashboardPage /> }]);
    fireEvent.click(await screen.findByRole('radio', { name: '7 дней' }));
    await waitFor(() => expect(loc.search).toContain('preset=7d'));
  });
});

const link = (over: Partial<ReferralLink> = {}): ReferralLink => ({
  id: 7,
  name: 'Канал EnglishDaily',
  channel: 'telegram_channel',
  code: 'ed_dec12',
  url: 'https://t.me/english_bot/app?startapp=ref_ed_dec12',
  status: 'active',
  comment: null,
  expires_at: null,
  created_by: 1,
  created_at: '2026-12-13T09:00:00Z',
  stats: { opens: 412, unique_users: 301, new_users: 238, activated: 174, retention_d7: 0.27 },
  ...over,
});

describe('Реферальные ссылки', () => {
  it('список и ошибка занятого кода под полем «Код» без сброса формы', async () => {
    routeGet({ '/admin/referral-links': { items: [link()], page: 1, page_size: 20, total: 1 } });
    apiMock.post.mockRejectedValue(new ApiError(409, 'REFERRAL_CODE_TAKEN', 'taken'));
    renderAt('/links', [{ path: '/links', element: <LinksPage /> }]);
    expect(await screen.findByTestId('link-row')).toHaveTextContent('27%');
    fireEvent.click(screen.getByTestId('create-link'));
    fireEvent.change(screen.getByLabelText('Название'), { target: { value: 'Пост' } });
    fireEvent.change(screen.getByLabelText('Код'), { target: { value: 'ed_dec12' } });
    fireEvent.click(screen.getByTestId('create-link-submit'));
    expect(await screen.findByTestId('link-code-error')).toHaveTextContent(
      'Такой код уже используется',
    );
    expect(screen.getByLabelText('Название')).toHaveValue('Пост');
    expect(apiMock.post).toHaveBeenCalledWith('/admin/referral-links', {
      name: 'Пост',
      channel: 'telegram_channel',
      code: 'ed_dec12',
    });
  });

  it('по умолчанию архив скрыт; фильтр «Архив» запрашивает архивные', async () => {
    routeGet({ '/admin/referral-links': { items: [], page: 1, page_size: 20, total: 0 } });
    renderAt('/links', [{ path: '/links', element: <LinksPage /> }]);
    await waitFor(() =>
      expect(apiMock.get).toHaveBeenCalledWith(
        '/admin/referral-links',
        expect.objectContaining({ include_archived: undefined }),
      ),
    );
    fireEvent.change(screen.getByTestId('links-status'), { target: { value: 'archived' } });
    await waitFor(() =>
      expect(apiMock.get).toHaveBeenCalledWith(
        '/admin/referral-links',
        expect.objectContaining({ status: 'archived', include_archived: true }),
      ),
    );
  });

  it('архивирование только после подтверждения; затем кнопки статуса пропадают', async () => {
    routeGet({
      '/admin/referral-links/7': link(),
      '/admin/referral-links/7/stats': {
        referral_link_id: 7,
        period: { from: '2026-11-14', to: '2026-12-13' },
        timezone: 'Europe/Moscow',
        metrics: {
          opens: 10,
          unique_users: 8,
          new_users: 5,
          new_users_inactive_link: 0,
          onboarded: 4,
          activated: 3,
          retention_d7: null,
        },
        funnel: [
          { step: 'opens', count: 10, conversion_from_prev: null },
          { step: 'new_users', count: 5, conversion_from_prev: 0.5 },
        ],
        daily_series: [{ date: '2026-12-13', opens: 10, new_users: 5 }],
      },
    });
    apiMock.patch.mockResolvedValue(link({ status: 'archived' }));
    renderAt('/links/7', [{ path: '/links/:id', element: <LinkPage /> }]);
    expect(await screen.findByTestId('link-metric-opens')).toHaveTextContent('10');
    expect(screen.getByTestId('link-metric-retention_d7')).toHaveTextContent('—');
    expect(screen.getByTestId('funnel')).toHaveTextContent('50%');
    fireEvent.click(screen.getByTestId('archive-link'));
    expect(apiMock.patch).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toHaveTextContent('Действие необратимо');
    fireEvent.click(screen.getByTestId('archive-confirm'));
    await waitFor(() =>
      expect(apiMock.patch).toHaveBeenCalledWith('/admin/referral-links/7', { status: 'archived' }),
    );
    await waitFor(() => expect(screen.queryByTestId('archive-link')).toBeNull());
    expect(screen.queryByTestId('pause-link')).toBeNull();
    expect(screen.getByTestId('link-status')).toHaveTextContent('В архиве');
  });

  it('«Скопировать ссылку» кладёт точный url', async () => {
    routeGet({
      '/admin/referral-links/7': link(),
      '/admin/referral-links/7/stats': new ApiError(500, 'INTERNAL_ERROR', 'x'),
    });
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    renderAt('/links/7', [{ path: '/links/:id', element: <LinkPage /> }]);
    fireEvent.click(await screen.findByTestId('copy-link'));
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith('https://t.me/english_bot/app?startapp=ref_ed_dec12'),
    );
    expect(await screen.findByRole('status')).toHaveTextContent('Скопировано');
  });
});

describe('Импорт контента', () => {
  const result = (over = {}) => ({
    import_id: 1,
    type: 'words',
    dry_run: true,
    status: 'validated',
    counts: { created: 2, updated: 0, unchanged: 0, errors: 0 },
    errors: [],
    audio_jobs: 0,
    ...over,
  });

  it('«Применить» активна только после успешной проверки того же файла', async () => {
    routeGet({});
    apiMock.upload
      .mockResolvedValueOnce(result())
      .mockResolvedValueOnce(result({ dry_run: false, status: 'applied', audio_jobs: 2 }));
    renderAt('/content', [{ path: '/content', element: <ContentPage /> }]);
    const file = new File(['{"type":"words","items":[]}'], 'words.json', {
      type: 'application/json',
      lastModified: 1,
    });
    fireEvent.change(screen.getByTestId('import-file'), { target: { files: [file] } });
    expect(screen.getByTestId('import-apply')).toBeDisabled();
    fireEvent.click(screen.getByTestId('import-check'));
    await waitFor(() => expect(screen.getByTestId('import-apply')).toBeEnabled());
    const form = apiMock.upload.mock.calls[0]?.[1] as FormData;
    expect(form.get('dry_run')).toBe('true');
    expect(form.get('type')).toBe('words');
    fireEvent.click(screen.getByTestId('import-apply'));
    await waitFor(() =>
      expect(screen.getByTestId('import-result')).toHaveAttribute('data-status', 'applied'),
    );
    expect((apiMock.upload.mock.calls[1]?.[1] as FormData).get('dry_run')).toBe('false');
    expect(screen.getByTestId('import-apply')).toBeDisabled();
  });

  it('ошибки показываются таблицей с номером строки', async () => {
    routeGet({});
    apiMock.upload.mockResolvedValue(
      result({
        status: 'failed',
        counts: { created: 0, updated: 0, unchanged: 0, errors: 1 },
        errors: [
          {
            row: 27,
            field: 'examples[0].source',
            code: 'ATTRIBUTION_MISSING',
            message: 'Не указан источник примера',
          },
        ],
      }),
    );
    renderAt('/content', [{ path: '/content', element: <ContentPage /> }]);
    fireEvent.change(screen.getByTestId('import-file'), {
      target: { files: [new File(['x'], 'w.csv')] },
    });
    fireEvent.click(screen.getByTestId('import-check'));
    expect(await screen.findByTestId('import-errors')).toHaveTextContent('ATTRIBUTION_MISSING');
    expect(screen.getByTestId('import-apply')).toBeDisabled();
  });
});

describe('Настройки', () => {
  it('отправляет только изменённое поле и показывает ошибку под полем', async () => {
    routeGet({});
    apiMock.patch.mockRejectedValue(
      new ApiError(422, 'VALIDATION_ERROR', 'bad', [
        { field: 'churn_threshold_days', issue: 'Минимум 7' },
      ]),
    );
    renderAt('/settings', [{ path: '/settings', element: <SettingsPage /> }]);
    const input = await screen.findByLabelText('Порог оттока, дней (7–90)');
    expect(screen.getByTestId('settings-save')).toBeDisabled();
    fireEvent.change(input, { target: { value: '5' } });
    fireEvent.click(screen.getByTestId('settings-save'));
    await waitFor(() =>
      expect(apiMock.patch).toHaveBeenCalledWith('/admin/settings', { churn_threshold_days: 5 }),
    );
    expect(await screen.findByTestId('churn_threshold_days-error')).toHaveTextContent('Минимум 7');
  });

  it('сообщает о запуске пересчёта оттока', async () => {
    routeGet({});
    apiMock.patch.mockResolvedValue({
      ...SETTINGS,
      churn_threshold_days: 21,
      recompute: { churn: 'queued' },
    });
    renderAt('/settings', [{ path: '/settings', element: <SettingsPage /> }]);
    fireEvent.change(await screen.findByLabelText('Порог оттока, дней (7–90)'), {
      target: { value: '21' },
    });
    fireEvent.click(screen.getByTestId('settings-save'));
    expect(await screen.findByRole('status')).toHaveTextContent('Пересчёт оттока запущен');
  });
});

describe('Когортная таблица', () => {
  it('не наступивший день — пустая ячейка, а не 0%', async () => {
    await import('../src/i18n');
    const data: RetentionResponse = {
      cohort: 'week',
      mode: 'classic',
      timezone: 'Europe/Moscow',
      days: [1, 7, 30],
      rows: [
        {
          cohort_start: '2026-11-30',
          size: 40,
          cells: [
            { day: 1, value_pct: 50, users: 20 },
            { day: 7, value_pct: 0, users: 0 },
            { day: 30, value_pct: null, users: null, reason: 'day_not_reached' },
          ],
        },
      ],
    };
    render(<RetentionTable data={data} />);
    const cells = screen.getAllByTestId('retention-cell');
    expect(cells.map((c) => c.textContent)).toEqual(['50%', '0%', '']);
    expect(cells[2]).toHaveAttribute('data-empty', 'true');
    expect(cells[0]).toHaveAttribute('title', '50% · 20 чел.');
  });
});
