import type { Level } from '@english-bot/api-contract';
import { type Rng, defaultRng, sample } from './rng';

export type PlacementLevel = 'A1' | 'A2' | 'B1';

/** Распределение вопросов стартового теста: 4 A1, 3 A2, 3 B1 (BE-06). */
export const PLACEMENT_DISTRIBUTION: Record<PlacementLevel, number> = { A1: 4, A2: 3, B1: 3 };

export function pickPlacementQuestions<T extends { level: PlacementLevel }>(
  pool: readonly T[],
  rng: Rng = defaultRng,
): T[] {
  const picked: T[] = [];
  for (const level of ['A1', 'A2', 'B1'] as const) {
    const candidates = pool.filter((q) => q.level === level);
    if (candidates.length < PLACEMENT_DISTRIBUTION[level]) {
      throw new Error(`В пуле стартового теста недостаточно вопросов ${level}`);
    }
    picked.push(...sample(candidates, PLACEMENT_DISTRIBUTION[level], rng));
  }
  return picked;
}

/**
 * Определение уровня (BE-06, ТЗ 15.4): A1-верных ≥ 3 и A2-верных ≥ 2 → A2;
 * дополнительно B1-верных ≥ 2 → B1; иначе A1.
 */
export function determineLevel(correct: Record<PlacementLevel, number>): Level {
  if (correct.A1 >= 3 && correct.A2 >= 2) return correct.B1 >= 2 ? 'B1' : 'A2';
  return 'A1';
}
