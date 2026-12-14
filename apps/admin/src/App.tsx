import type { User } from '@english-bot/api-contract/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { type ReactNode, Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BrowserRouter, NavLink, Navigate, Route, Routes, useLocation } from 'react-router';
import { type AdminSession, loginWithInitData, telegramInitData } from './api/auth';
import { api } from './api/client';
import { queryClient } from './api/queries';
import { Button, Toaster, cx } from './components/ui';
import { errorMessage } from './i18n';
import { LoginPage } from './pages/LoginPage';

const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const ActivityPage = lazy(() => import('./pages/ActivityPage'));
const UsersPage = lazy(() => import('./pages/UsersPage'));
const LinksPage = lazy(() => import('./pages/LinksPage'));
const LinkPage = lazy(() => import('./pages/LinkPage'));
const ContentPage = lazy(() => import('./pages/ContentPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const AuditPage = lazy(() => import('./pages/AuditPage'));

export const NAV = [
  { to: '/', key: 'dashboard' },
  { to: '/activity', key: 'activity' },
  { to: '/users', key: 'users' },
  { to: '/links', key: 'links' },
  { to: '/content', key: 'content' },
  { to: '/settings', key: 'settings' },
  { to: '/audit', key: 'audit' },
] as const;

/** Фильтры периода переносятся между отчётами: «Дашборд → Активность» с тем же периодом. */
export function carryPeriod(search: string): string {
  const from = new URLSearchParams(search);
  const to = new URLSearchParams();
  for (const key of ['preset', 'from', 'to']) {
    const v = from.get(key);
    if (v) to.set(key, v);
  }
  const s = to.toString();
  return s ? `?${s}` : '';
}

function Layout({
  session,
  onLogout,
  children,
}: {
  session: AdminSession;
  onLogout: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const { search } = useLocation();
  const [open, setOpen] = useState(false);
  return (
    <div className="min-h-screen md:grid md:grid-cols-[220px_1fr]">
      <aside className="border-b border-line bg-panel md:min-h-screen md:border-b-0 md:border-r">
        <div className="flex items-center justify-between px-4 py-3">
          <span className="font-semibold">{t('app.title')}</span>
          <button
            type="button"
            className="min-h-tap px-2 md:hidden"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            {t('app.menu')}
          </button>
        </div>
        <nav className={cx('px-2 pb-3 md:block', open ? 'block' : 'hidden')}>
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={`${item.to}${['/', '/activity', '/users'].includes(item.to) ? carryPeriod(search) : ''}`}
              end={item.to === '/'}
              onClick={() => setOpen(false)}
              className={({ isActive }) =>
                cx(
                  'block rounded-md px-3 py-2 text-sm',
                  isActive ? 'bg-brand/10 font-semibold text-brand' : 'hover:bg-bg',
                )
              }
            >
              {t(`nav.${item.key}`)}
            </NavLink>
          ))}
          <div className="mt-4 border-t border-line px-3 pt-3 text-xs text-muted">
            <p className="mb-2 truncate">{session.nickname}</p>
            <Button variant="ghost" onClick={onLogout}>
              {t('app.logout')}
            </Button>
          </div>
        </nav>
      </aside>
      <main className="min-w-0 p-4 md:p-6">{children}</main>
    </div>
  );
}

type AuthState =
  | { status: 'checking' }
  | { status: 'anonymous'; error?: string }
  | { status: 'denied' }
  | { status: 'ready'; session: AdminSession };

/** Вход: внутри Telegram — по initData Mini App, в браузере — токен вкладки или виджет. */
function useAdminAuth() {
  const [state, setState] = useState<AuthState>({ status: 'checking' });
  const accept = useCallback(
    (session: AdminSession) =>
      setState(session.role === 'admin' ? { status: 'ready', session } : { status: 'denied' }),
    [],
  );

  useEffect(() => {
    const unsubscribe = api.onUnauthorized(() => setState({ status: 'anonymous' }));
    const initData = telegramInitData();
    const run = async () => {
      try {
        if (initData) return accept(await loginWithInitData(initData));
        if (api.authenticated) {
          const me = await api.get<User>('/me');
          return accept({ id: me.id, nickname: me.nickname, role: me.role });
        }
        setState({ status: 'anonymous' });
      } catch (error) {
        setState({ status: 'anonymous', error: errorMessage(error) });
      }
    };
    void run();
    return () => {
      unsubscribe();
    };
  }, [accept]);

  const logout = () => {
    api.setToken(null);
    queryClient.clear();
    setState({ status: 'anonymous' });
  };
  return { state, accept, logout };
}

function Shell() {
  const { t } = useTranslation();
  const { state, accept, logout } = useAdminAuth();
  if (state.status === 'checking') return <p className="p-6 text-muted">{t('common.loading')}</p>;
  if (state.status === 'denied') {
    return (
      <div className="mx-auto max-w-md p-6 text-center" data-testid="denied">
        <h1 className="mb-2 text-xl font-semibold">{t('login.denied_title')}</h1>
        <p className="mb-4 text-muted">{t('login.denied_text')}</p>
        <Button onClick={logout}>{t('app.logout')}</Button>
      </div>
    );
  }
  if (state.status === 'anonymous') return <LoginPage error={state.error} onLogin={accept} />;
  return (
    <Layout session={state.session} onLogout={logout}>
      <Suspense fallback={<p className="text-muted">{t('common.loading')}</p>}>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/activity" element={<ActivityPage />} />
          <Route path="/users" element={<UsersPage />} />
          <Route path="/links" element={<LinksPage />} />
          <Route path="/links/:id" element={<LinkPage />} />
          <Route path="/content" element={<ContentPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/audit" element={<AuditPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </Layout>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '')}>
        <Shell />
      </BrowserRouter>
      <Toaster />
    </QueryClientProvider>
  );
}
