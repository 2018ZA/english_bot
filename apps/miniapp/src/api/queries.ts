import type {
  Attempt,
  CheatsheetResponse,
  GrammarLessonResponse,
  GrammarSectionsResponse,
  HomeResponse,
  LeaderboardPeriod,
  LeaderboardResponse,
  Level,
  PlacementTestResponse,
  SourcesResponse,
  StartSessionRequest,
  StatsResponse,
  TopicDetail,
  TopicCard,
  User,
} from '@english-bot/api-contract/client';
import { QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from './client';
import { api } from './instance';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: (count, error) =>
        count < 2 && error instanceof ApiError && (error.code === 'network' || error.status >= 500),
      refetchOnWindowFocus: true,
    },
  },
});

export const keys = {
  me: ['me'] as const,
  home: ['home'] as const,
  topics: (p: { level?: Level; q?: string }) => ['topics', p] as const,
  topic: (id: number) => ['topic', id] as const,
  grammar: ['grammar'] as const,
  lesson: (id: number) => ['grammar-lesson', id] as const,
  cheatsheet: (section: string) => ['cheatsheet', section] as const,
  leaderboard: (period: LeaderboardPeriod) => ['leaderboard', period] as const,
  stats: (range: string) => ['stats', range] as const,
  sources: ['sources'] as const,
  activeSession: ['session', 'active'] as const,
};

export const useMe = () => useQuery({ queryKey: keys.me, queryFn: () => api.get<User>('/me') });
export const useHome = () =>
  useQuery({ queryKey: keys.home, queryFn: () => api.get<HomeResponse>('/home') });

export function useTopics(level: Level | undefined, q: string) {
  const params = new URLSearchParams();
  if (level) params.set('level', level);
  if (q.length >= 2) params.set('q', q);
  const query = params.toString();
  return useQuery({
    queryKey: keys.topics({ level, q: q.length >= 2 ? q : undefined }),
    queryFn: () => api.get<{ items: TopicCard[] }>(`/topics${query ? `?${query}` : ''}`),
    placeholderData: (prev) => prev,
  });
}

export const useTopic = (id: number) =>
  useQuery({ queryKey: keys.topic(id), queryFn: () => api.get<TopicDetail>(`/topics/${id}`) });
export const useGrammar = () =>
  useQuery({
    queryKey: keys.grammar,
    queryFn: () => api.get<GrammarSectionsResponse>('/grammar/sections'),
  });
export const useGrammarLesson = (id: number) =>
  useQuery({
    queryKey: keys.lesson(id),
    queryFn: () => api.get<GrammarLessonResponse>(`/grammar/lessons/${id}`),
  });
export const useCheatsheet = (section: string) =>
  useQuery({
    queryKey: keys.cheatsheet(section),
    queryFn: () => api.get<CheatsheetResponse>(`/grammar/cheatsheet?section=${section}`),
    staleTime: Infinity,
  });
export const useLeaderboard = (period: LeaderboardPeriod) =>
  useQuery({
    queryKey: keys.leaderboard(period),
    queryFn: () => api.get<LeaderboardResponse>(`/leaderboard?period=${period}`),
    refetchInterval: 60_000,
  });
export const useStats = (range: '7d' | '30d') =>
  useQuery({
    queryKey: keys.stats(range),
    queryFn: () => api.get<StatsResponse>(`/me/stats?range=${range}`),
    placeholderData: (p) => p,
  });
export const useSources = () =>
  useQuery({
    queryKey: keys.sources,
    queryFn: () => api.get<SourcesResponse>('/content/sources'),
    staleTime: Infinity,
  });
export const fetchPlacementTest = () =>
  api.get<PlacementTestResponse>('/onboarding/placement-test');

/** Старт урока (BE-10); активная попытка кладётся в кеш для плеера. */
export function useStartSession() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (req: StartSessionRequest) => api.post<Attempt>('/sessions', req),
    onSuccess: (attempt) => {
      qc.setQueryData(keys.activeSession, { attempt });
      void qc.invalidateQueries({ queryKey: keys.home });
    },
  });
}

/** После урока обновляем всё, что зависит от прогресса (FE-08). */
export function invalidateProgress(qc: QueryClient): void {
  for (const key of [
    keys.home,
    keys.me,
    ['stats'],
    ['leaderboard'],
    ['topics'],
    ['topic'],
    keys.grammar,
  ]) {
    void qc.invalidateQueries({ queryKey: key });
  }
}
