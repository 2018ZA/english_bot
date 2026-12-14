import type { Settings } from '@english-bot/api-contract/client';
import { QueryClient, useQuery } from '@tanstack/react-query';
import { ApiError, api } from './client';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      refetchOnWindowFocus: false,
      retry: (count, error) =>
        count < 1 && error instanceof ApiError && (error.code === 'network' || error.status >= 500),
    },
  },
});

export const useSettings = () =>
  useQuery({
    queryKey: ['admin', 'settings'],
    queryFn: () => api.get<Settings>('/admin/settings'),
  });

/** Часовой пояс отчётов: даты фильтров и подписи — в нём (ADM-02). */
export function useReportTimezone(): string {
  return useSettings().data?.report_timezone ?? 'Europe/Moscow';
}
