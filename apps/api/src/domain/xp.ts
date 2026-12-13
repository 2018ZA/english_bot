import type { AttemptKind, XpRules } from '@english-bot/api-contract';

/** XP за каждый засчитанный ответ по типу урока (FR-P1, BE-12). */
export function xpPerAnswer(kind: AttemptKind, rules: XpRules): number {
  switch (kind) {
    case 'words':
      return rules.new_word_correct;
    case 'review':
      return rules.review_correct;
    case 'grammar':
    case 'grammar_review':
      return rules.grammar_correct;
  }
}

export interface XpCalculation {
  answersXp: number;
  bonusXp: number;
  total: number;
  capped: boolean;
}

/**
 * Начисление XP за урок с учётом дневного лимита (FR-P3): начисляется не больше остатка.
 * Лимит урезает сначала бонус, затем XP за ответы — суммарно не больше `daily_cap - earnedToday`.
 */
export function calculateLessonXp(
  kind: AttemptKind,
  eligibleCorrect: number,
  earnedToday: number,
  rules: XpRules,
): XpCalculation {
  const rawAnswers = eligibleCorrect * xpPerAnswer(kind, rules);
  const rawBonus = rules.lesson_bonus;
  const remaining = Math.max(0, rules.daily_cap - earnedToday);
  const answersXp = Math.min(rawAnswers, remaining);
  const bonusXp = Math.min(rawBonus, remaining - answersXp);
  return {
    answersXp,
    bonusXp,
    total: answersXp + bonusXp,
    capped: answersXp + bonusXp < rawAnswers + rawBonus,
  };
}

/**
 * Ответ засчитывается в XP (BE-11): верный, не быстрее `min_answer_ms` по клиенту
 * и по серверному интервалу с предыдущим ответом, и это не повтор ошибки.
 */
export function isXpEligible(input: {
  isCorrect: boolean;
  timeMs: number;
  serverGapMs: number | null;
  isRetry: boolean;
  minAnswerMs: number;
}): boolean {
  return (
    input.isCorrect &&
    !input.isRetry &&
    input.timeMs >= input.minAnswerMs &&
    (input.serverGapMs === null || input.serverGapMs >= input.minAnswerMs)
  );
}
