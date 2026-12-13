import type { DailyGoalMinutes, DailyPlanStep } from '@english-bot/api-contract';

/** При большем числе слов к повторению новые слова не выдаются (ТЗ 15.3). */
export const REVIEW_OVERLOAD_THRESHOLD = 50;
/** До этого числа повторений новые слова выдаются полностью (шкала методиста). */
export const REVIEW_LIGHT_THRESHOLD = 20;
export const REVIEW_BATCH = 20;

const REDUCED: Record<DailyGoalMinutes, number> = { 5: 3, 10: 5, 15: 8 };

/**
 * Новых слов в день (ТЗ 15.3 + шкала методиста, docs/methodology.md п. f):
 * к повторению ≤ 20 → 5/10/15 по дневной цели; 21–50 → 3/5/8; > 50 → 0.
 */
export function newWordsForGoal(goal: DailyGoalMinutes, reviewDue = 0): number {
  if (reviewDue > REVIEW_OVERLOAD_THRESHOLD) return 0;
  if (reviewDue > REVIEW_LIGHT_THRESHOLD) return REDUCED[goal];
  return goal;
}

export interface PlanInput {
  dailyGoalMin: DailyGoalMinutes;
  reviewDue: number;
  recommendedTopicId: number | null;
  nextGrammarLessonId: number | null;
  /**
   * Раздел для смешанной практики: пора повторить (пройдено ≥ 2 новых урока после последней
   * практики) или все уроки пройдены. Имеет приоритет над новым уроком грамматики.
   */
  grammarReviewSectionId: number | null;
}

/** План дня (BE-13, ТЗ 15.3): повторение раньше нового, затем новые слова, затем грамматика. */
export function buildDailyPlan(input: PlanInput): DailyPlanStep[] {
  const plan: DailyPlanStep[] = [];
  if (input.reviewDue > 0) {
    plan.push({ step: 'review', count: Math.min(input.reviewDue, REVIEW_BATCH) });
  }
  const newWords = newWordsForGoal(input.dailyGoalMin, input.reviewDue);
  if (input.recommendedTopicId !== null && newWords > 0) {
    plan.push({ step: 'words', topic_id: input.recommendedTopicId, count: newWords });
  }
  if (input.grammarReviewSectionId !== null) {
    plan.push({ step: 'grammar_review', section_id: input.grammarReviewSectionId });
  } else if (input.nextGrammarLessonId !== null) {
    plan.push({ step: 'grammar', lesson_id: input.nextGrammarLessonId });
  }
  return plan;
}

/** Предложение повысить уровень: точность последних 3 уроков слов > 90% (ТЗ 15.4). */
export function shouldSuggestLevelUp(lastAccuracies: readonly number[]): boolean {
  return lastAccuracies.length >= 3 && lastAccuracies.slice(0, 3).every((a) => a > 0.9);
}

/** Сколько новых пройденных уроков раздела между смешанными практиками (методист, п. f). */
export const GRAMMAR_REVIEW_EVERY = 2;
