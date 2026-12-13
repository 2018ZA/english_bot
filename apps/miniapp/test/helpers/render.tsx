import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import '../../src/i18n';
import { Toaster } from '../../src/components/ui';

export let currentPath = '/';

function PathSpy() {
  currentPath = useLocation().pathname;
  return null;
}

/** Экран внутри роутера и QueryClient без повторов — как в приложении, но изолированно. */
export function renderAt(path: string, routes: { path: string; element: ReactElement }[]) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const utils = render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[path]}>
        <PathSpy />
        <Routes>
          {routes.map((r) => (
            <Route key={r.path} path={r.path} element={r.element} />
          ))}
          <Route path="*" element={<div data-testid="elsewhere" />} />
        </Routes>
        <Toaster />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { ...utils, qc };
}
