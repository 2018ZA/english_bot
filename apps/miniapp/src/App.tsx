import type { Screen } from '@english-bot/api-contract/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { Suspense, lazy, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { BrowserRouter, NavLink, Navigate, Route, Routes, useLocation } from 'react-router';
import { ApiError } from './api/client';
import { api, tracker } from './api/instance';
import { queryClient } from './api/queries';
import { SkeletonList, Toaster, cx } from './components/ui';
import { FatalScreenView } from './pages/FatalScreen';
import { HomePage } from './pages/HomePage';
import { LearnPage } from './pages/LearnPage';
import { type FatalScreen, useApp } from './store/app';
import { initTelegram, webApp } from './telegram/webapp';

const OnboardingPage = lazy(() => import('./pages/OnboardingPage'));
const TopicPage = lazy(() => import('./pages/TopicPage'));
const GrammarLessonPage = lazy(() => import('./pages/GrammarLessonPage'));
const CheatsheetPage = lazy(() => import('./pages/CheatsheetPage'));
const PlayerPage = lazy(() => import('./pages/player/PlayerPage'));
const LeaderboardPage = lazy(() => import('./pages/LeaderboardPage'));
const ProfilePage = lazy(() => import('./pages/ProfilePage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const SourcesPage = lazy(() => import('./pages/SourcesPage'));
const PrivacyPage = lazy(() => import('./pages/PrivacyPage'));

/** Код ошибки входа → экран вместо приложения (FE-03). */
export function fatalFor(error: unknown): FatalScreen {
  if (!(error instanceof ApiError)) return 'generic';
  if (error.code === 'network') return 'network';
  if (error.code === 'USER_BLOCKED') return 'blocked';
  if (
    error.code === 'INIT_DATA_EXPIRED' ||
    error.code === 'INIT_DATA_INVALID' ||
    error.code === 'UNAUTHORIZED'
  ) {
    return 'restart';
  }
  return 'generic';
}

/** Маршрут → идентификатор экрана для screen_view (FE-12). */
export function screenFor(path: string): Screen | null {
  if (path === '/') return 'home';
  if (path.startsWith('/onboarding')) return 'onboarding_goal';
  if (path === '/learn') return 'catalog';
  if (path.startsWith('/topics/')) return 'topic';
  if (path.startsWith('/grammar/lessons/')) return 'lesson_theory';
  if (path.startsWith('/grammar/cheatsheet')) return 'cheatsheet';
  if (path === '/lesson') return 'exercise';
  if (path === '/leaderboard') return 'leaderboard';
  if (path === '/profile') return 'profile';
  if (path === '/settings') return 'settings';
  if (path === '/sources') return 'sources';
  if (path === '/privacy') return 'privacy';
  return null;
}

async function signIn(): Promise<void> {
  const { setUser, setFatal, reset } = useApp.getState();
  reset();
  try {
    const auth = await api.authenticate();
    setUser(auth.user);
  } catch (error) {
    setFatal(fatalFor(error));
  }
}

function useBootstrap(): void {
  useEffect(() => {
    if (!initTelegram()) {
      useApp.getState().setFatal('outside');
      return;
    }
    const unsubscribe = api.onAuthenticated((auth) => useApp.getState().setUser(auth.user));
    void signIn();
    const stop = tracker.start();
    const onVisibility = () => tracker.setVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', onVisibility);
    const app = webApp();
    const onActivated = () => tracker.setVisible(true);
    const onDeactivated = () => tracker.setVisible(false);
    app?.onEvent('activated', onActivated);
    app?.onEvent('deactivated', onDeactivated);
    return () => {
      unsubscribe();
      stop();
      document.removeEventListener('visibilitychange', onVisibility);
      app?.offEvent('activated', onActivated);
      app?.offEvent('deactivated', onDeactivated);
    };
  }, []);
}

function ScreenTracker() {
  const { pathname } = useLocation();
  useEffect(() => {
    const screen = screenFor(pathname);
    if (screen) tracker.screen(screen);
  }, [pathname]);
  return null;
}

const TABS = [
  { to: '/', key: 'home', icon: '🏠' },
  { to: '/learn', key: 'learn', icon: '📚' },
  { to: '/leaderboard', key: 'leaderboard', icon: '🏆' },
  { to: '/profile', key: 'profile', icon: '👤' },
] as const;

/** Высота нижней навигации с безопасной зоной: над ней встаёт DOM-кнопка главного действия. */
const TAB_BAR_HEIGHT = 'calc(57px + var(--safe-bottom, 0px))';

function TabBar() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const visible = TABS.some((tab) => tab.to === pathname);
  useEffect(() => {
    const root = document.documentElement.style;
    const clear = () => {
      root.removeProperty('--tabbar-h');
      root.removeProperty('--tabbar-safe');
    };
    if (!visible) return clear();
    // Безопасную зону уже занимает навигация: кнопке над ней своя не нужна.
    root.setProperty('--tabbar-h', TAB_BAR_HEIGHT);
    root.setProperty('--tabbar-safe', '0px');
    return clear;
  }, [visible]);
  if (!visible) return null;
  return (
    <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-bg-secondary bg-bg pb-[var(--safe-bottom,0px)]">
      <ul className="mx-auto flex max-w-xl">
        {TABS.map((tab) => (
          <li key={tab.to} className="flex-1">
            <NavLink
              to={tab.to}
              end
              data-testid={`tab-${tab.key}`}
              className={({ isActive }) =>
                cx(
                  'flex min-h-[56px] flex-col items-center justify-center text-xs',
                  isActive ? 'text-button' : 'text-hint',
                )
              }
            >
              <span aria-hidden className="text-xl">
                {tab.icon}
              </span>
              {t(`tabs.${tab.key}`)}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Новый пользователь — на онбординг, существующий — на главную (FE-03). */
function OnboardingGate({ children }: { children: React.ReactNode }) {
  const user = useApp((s) => s.user);
  const { pathname } = useLocation();
  if (user && !user.onboarding_completed && !pathname.startsWith('/onboarding')) {
    return <Navigate to="/onboarding" replace />;
  }
  return <>{children}</>;
}

function AppRoutes() {
  return (
    <OnboardingGate>
      <ScreenTracker />
      <Suspense
        fallback={
          <div className="p-4">
            <SkeletonList />
          </div>
        }
      >
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/onboarding" element={<OnboardingPage />} />
          <Route path="/learn" element={<LearnPage />} />
          <Route path="/topics/:id" element={<TopicPage />} />
          <Route path="/grammar/lessons/:id" element={<GrammarLessonPage />} />
          <Route path="/grammar/cheatsheet/:section" element={<CheatsheetPage />} />
          <Route path="/lesson" element={<PlayerPage />} />
          <Route path="/leaderboard" element={<LeaderboardPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/sources" element={<SourcesPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
      <TabBar />
      <Toaster />
    </OnboardingGate>
  );
}

function Shell() {
  useBootstrap();
  const status = useApp((s) => s.status);
  const fatal = useApp((s) => s.fatal);
  if (status === 'fatal' && fatal)
    return <FatalScreenView screen={fatal} onRetry={() => void signIn()} />;
  if (status === 'loading') {
    return (
      <div className="mx-auto max-w-xl p-4 pt-[calc(var(--safe-top,0px)+16px)]">
        <SkeletonList count={5} />
      </div>
    );
  }
  return <AppRoutes />;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Shell />
      </BrowserRouter>
    </QueryClientProvider>
  );
}
