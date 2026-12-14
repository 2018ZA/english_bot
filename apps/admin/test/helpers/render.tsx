import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { apiMock } from './api-mock';
import '../../src/i18n';
import { Toaster } from '../../src/components/ui';

export const loc = { pathname: '/', search: '' };

function Spy() {
  const l = useLocation();
  loc.pathname = l.pathname;
  loc.search = l.search;
  return null;
}

export function renderAt(path: string, routes: { path: string; element: ReactElement }[]) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[path]}>
        <Spy />
        <Routes>
          {routes.map((r) => (
            <Route key={r.path} path={r.path} element={r.element} />
          ))}
          <Route path="*" element={<div data-testid="elsewhere" />} />
        </Routes>
      </MemoryRouter>
      <Toaster />
    </QueryClientProvider>,
  );
}

export { apiMock };

export const SETTINGS = {
  churn_threshold_days: 14,
  report_timezone: 'Europe/Moscow',
  xp_rules: {
    new_word_correct: 10,
    review_correct: 5,
    grammar_correct: 10,
    lesson_bonus: 20,
    daily_cap: 2000,
    min_answer_ms: 300,
  },
  fsrs: { request_retention: 0.9, fast_ms: 2500, slow_ms: 10000 },
  features: { reminders: false },
};

/** Ответы GET по пути; /admin/settings отвечает всегда. */
export function routeGet(routes: Record<string, unknown>) {
  apiMock.get.mockImplementation(async (path: string) => {
    if (path === '/admin/settings') return SETTINGS;
    if (path in routes) {
      const v = routes[path];
      if (v instanceof Error) throw v;
      return v;
    }
    throw new Error(`unexpected GET ${path}`);
  });
}
