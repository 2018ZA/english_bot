import type { AdminLoginResponse, AuthResponse, Role } from '@english-bot/api-contract/client';
import { api } from './client';

export interface AdminSession {
  id: number;
  nickname: string;
  role: Role;
}

interface TelegramWebAppLike {
  initData: string;
  platform?: string;
  ready?: () => void;
  expand?: () => void;
}

/** initData Mini App, если админка открыта внутри Telegram (вкладка «Админ-панель»). */
export function telegramInitData(): string | null {
  const app = (window as unknown as { Telegram?: { WebApp?: TelegramWebAppLike } }).Telegram
    ?.WebApp;
  return app?.initData ? app.initData : null;
}

const uuid = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : '00000000-0000-4000-8000-000000000000'.replace(/0/g, () =>
        ((Math.random() * 16) | 0).toString(16),
      );

/**
 * Вход внутри Mini App: обычный POST /auth по initData. Роль берётся сервером из БД при каждом
 * запросе, поэтому токен пользователя с ролью admin проходит AdminGuard (ADM-01).
 */
export async function loginWithInitData(initData: string): Promise<AdminSession> {
  const res = await api.post<AuthResponse>(
    '/auth',
    { app_session_id: uuid(), platform: 'unknown' },
    { Authorization: `tma ${initData}` },
  );
  api.setToken(res.access_token);
  return { id: res.user.id, nickname: res.user.nickname, role: res.user.role };
}

/** Данные Telegram Login Widget (ADM-01): подпись проверяет сервер. */
export interface WidgetUser {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
  auth_date: number;
  hash: string;
}

export async function loginWithWidget(user: WidgetUser): Promise<AdminSession> {
  const res = await api.post<AdminLoginResponse>('/admin/auth/telegram-login', user);
  api.setToken(res.access_token);
  return { id: res.admin.id, nickname: res.admin.nickname, role: res.admin.role };
}
