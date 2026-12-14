import type * as ClientModule from '../src/api/client';
import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { apiMock, routeGet } from './helpers/render';

vi.mock('../src/api/client', async (importActual) => {
  const actual = await importActual<typeof ClientModule>();
  const { apiMock: mock } = await import('./helpers/api-mock');
  return { ...actual, api: mock };
});

const auth = (role: string) => ({
  access_token: 'jwt',
  expires_in: 3600,
  expires_at: '2026-12-13T12:00:00Z',
  user: { id: 1, nickname: 'Сова', role },
  is_new: false,
  onboarding_required: false,
});

beforeEach(() => {
  window.history.pushState({}, '', '/admin/');
  apiMock.post.mockReset();
  apiMock.get.mockReset();
  apiMock.authenticated = false;
});

afterEach(() => {
  delete (window as { Telegram?: unknown }).Telegram;
});

describe('вход в админку', () => {
  it('внутри Telegram входит по initData; пользователь без роли видит «Нет доступа»', async () => {
    (window as { Telegram?: unknown }).Telegram = { WebApp: { initData: 'query_id=1&hash=abc' } };
    apiMock.post.mockResolvedValue(auth('user'));
    render(<App />);
    expect(await screen.findByTestId('denied')).toHaveTextContent('Нет доступа');
    expect(apiMock.post).toHaveBeenCalledWith(
      '/auth',
      expect.objectContaining({ platform: 'unknown' }),
      { Authorization: 'tma query_id=1&hash=abc' },
    );
  });

  it('админ внутри Telegram попадает на дашборд', async () => {
    (window as { Telegram?: unknown }).Telegram = { WebApp: { initData: 'query_id=1&hash=abc' } };
    apiMock.post.mockResolvedValue(auth('admin'));
    routeGet({ '/admin/overview': new Error('skip') });
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Дашборд' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Журнал' })).toBeInTheDocument();
  });

  it('в браузере без токена показывает вход через виджет', async () => {
    render(<App />);
    expect(await screen.findByTestId('login')).toHaveTextContent('Вход в админку');
  });
});
