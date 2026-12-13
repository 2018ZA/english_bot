import { diffDays } from './time';

export interface StreakState {
  current: number;
  best: number;
  lastDate: string | null;
}

export interface StreakUpdate extends StreakState {
  increased: boolean;
  reset: boolean;
  changed: boolean;
}

/**
 * Обновление серии при завершении урока (BE-12, FR-P4): день — дата в поясе пользователя.
 * Сегодня уже засчитан → без изменений; вчера → +1; иначе → 1.
 */
export function applyLessonToStreak(state: StreakState, today: string): StreakUpdate {
  if (state.lastDate === today) {
    return { ...state, increased: false, reset: false, changed: false };
  }
  const continues = state.lastDate !== null && diffDays(state.lastDate, today) === 1;
  const current = continues ? state.current + 1 : 1;
  return {
    current,
    best: Math.max(state.best, current),
    lastDate: today,
    increased: true,
    reset: !continues && state.current > 0,
    changed: true,
  };
}

/** Отображаемая серия: 0, если последний урок был раньше вчерашнего дня (BE-13). */
export function displayStreak(
  state: StreakState,
  today: string,
): { current: number; atRisk: boolean } {
  if (state.lastDate === null) return { current: 0, atRisk: false };
  const gap = diffDays(state.lastDate, today);
  if (gap > 1) return { current: 0, atRisk: false };
  return { current: state.current, atRisk: gap === 1 && state.current > 0 };
}
