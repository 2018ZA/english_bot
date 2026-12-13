import type { FsrsSettings } from '@english-bot/api-contract';
import {
  type Card,
  type FSRS,
  type Grade,
  Rating,
  State,
  createEmptyCard,
  fsrs,
  generatorParameters,
} from 'ts-fsrs';

export type ReviewRating = 'again' | 'hard' | 'good' | 'easy';

/** Порог «выучено»: 3 верных ответа подряд в разные календарные дни (US-03, BE-09). */
export const LEARNED_STREAK = 3;
/** Максимальный интервал до повтора после ошибки. */
export const RELEARN_MAX_MS = 24 * 60 * 60 * 1000;

export interface WordSrsState {
  status: 'learning' | 'learned';
  fsrsState: number;
  stability: number;
  difficulty: number;
  reps: number;
  lapses: number;
  learningSteps: number;
  scheduledDays: number;
  dueAt: Date;
  correctStreak: number;
  lastCorrectDate: string | null;
  lastReviewedAt: Date | null;
}

export interface ScheduleResult {
  state: WordSrsState;
  becameLearned: boolean;
  log: { rating: ReviewRating; stateBefore: number; elapsedDays: number; scheduledDays: number };
}

/**
 * Автооценка ответа (BE-09, ТЗ 15.1): есть ошибка → Again; все верно и последний ответ
 * дольше slow_ms → Hard; быстрее fast_ms → Easy; иначе Good.
 * Уточнения методиста (docs/methodology.md п. a, i): ответ, засчитанный с опечаткой, даёт
 * не выше Hard; в уроке новых слов оценка не выше Good (`maxGood`) — первое знакомство
 * не должно сразу давать длинный интервал.
 */
export function rateAnswers(
  answers: readonly { isCorrect: boolean; timeMs: number; withTypo?: boolean }[],
  settings: Pick<FsrsSettings, 'fast_ms' | 'slow_ms'>,
  options: { maxGood?: boolean } = {},
): ReviewRating {
  if (answers.length === 0 || answers.some((a) => !a.isCorrect)) return 'again';
  if (answers.some((a) => a.withTypo)) return 'hard';
  const last = answers[answers.length - 1] as { timeMs: number };
  if (last.timeMs > settings.slow_ms) return 'hard';
  if (last.timeMs < settings.fast_ms) return options.maxGood ? 'good' : 'easy';
  return 'good';
}

const RATING_MAP: Record<ReviewRating, Grade> = {
  again: Rating.Again,
  hard: Rating.Hard,
  good: Rating.Good,
  easy: Rating.Easy,
};

/**
 * Планировщик FSRS. Короткие шаги обучения отключены: слово повторяется в рамках дневных
 * сессий, а не через минуты; fuzz выключен для детерминированности расписания.
 */
export function createScheduler(requestRetention: number): FSRS {
  return fsrs(
    generatorParameters({
      request_retention: requestRetention,
      enable_short_term: false,
      enable_fuzz: false,
      maximum_interval: 365,
    }),
  );
}

/**
 * Чистая функция: новое состояние слова после урока. `today` — календарная дата ответа
 * в часовом поясе пользователя (для правила «не чаще раза в день»).
 */
export function scheduleWord(
  scheduler: FSRS,
  prev: WordSrsState | null,
  rating: ReviewRating,
  now: Date,
  today: string,
): ScheduleResult {
  const card: Card = prev ? toCard(prev) : createEmptyCard(now);
  const elapsedDays = prev?.lastReviewedAt
    ? Math.max(0, Math.floor((now.getTime() - prev.lastReviewedAt.getTime()) / 86_400_000))
    : 0;
  const { card: next } = scheduler.next(card, now, RATING_MAP[rating]);
  // Ошибка → слово возвращается на повторение не позже чем через сутки (BE-09):
  // короткие шаги FSRS отключены, поэтому ограничиваем интервал после Again вручную.
  if (rating === 'again' && next.due.getTime() - now.getTime() > RELEARN_MAX_MS) {
    next.due = new Date(now.getTime() + RELEARN_MAX_MS);
    next.scheduled_days = 1;
  }

  let correctStreak = prev?.correctStreak ?? 0;
  let lastCorrectDate = prev?.lastCorrectDate ?? null;
  if (rating === 'again') {
    correctStreak = 0;
  } else if (lastCorrectDate !== today) {
    correctStreak += 1;
    lastCorrectDate = today;
  }
  const status = rating !== 'again' && correctStreak >= LEARNED_STREAK ? 'learned' : 'learning';

  return {
    state: {
      status,
      fsrsState: next.state,
      stability: next.stability,
      difficulty: next.difficulty,
      reps: next.reps,
      lapses: next.lapses,
      learningSteps: next.learning_steps,
      scheduledDays: next.scheduled_days,
      dueAt: next.due,
      correctStreak,
      lastCorrectDate,
      lastReviewedAt: now,
    },
    becameLearned: status === 'learned' && prev?.status !== 'learned',
    log: {
      rating,
      stateBefore: card.state,
      elapsedDays,
      scheduledDays: next.scheduled_days,
    },
  };
}

function toCard(s: WordSrsState): Card {
  return {
    due: s.dueAt,
    stability: s.stability,
    difficulty: s.difficulty,
    elapsed_days: 0,
    scheduled_days: s.scheduledDays,
    learning_steps: s.learningSteps,
    reps: s.reps,
    lapses: s.lapses,
    state: s.fsrsState as State,
    last_review: s.lastReviewedAt ?? undefined,
  };
}
