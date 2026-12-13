import type { User } from '@english-bot/api-contract/client';
import { create } from 'zustand';

/** Экран, который показывается вместо приложения (FE-03). */
export type FatalScreen = 'outside' | 'restart' | 'blocked' | 'network' | 'generic';

interface AppState {
  status: 'loading' | 'ready' | 'fatal';
  fatal: FatalScreen | null;
  user: User | null;
  setUser(user: User): void;
  setFatal(screen: FatalScreen): void;
  reset(): void;
}

/** Состояние сессии: JWT здесь не хранится — он только в памяти ApiClient. */
export const useApp = create<AppState>((set) => ({
  status: 'loading',
  fatal: null,
  user: null,
  setUser: (user) => set({ user, status: 'ready', fatal: null }),
  setFatal: (fatal) => set({ fatal, status: 'fatal' }),
  reset: () => set({ status: 'loading', fatal: null, user: null }),
}));
