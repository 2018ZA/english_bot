import type { Attempt, AttemptItem, IntroCard } from '@english-bot/api-contract/client';

/** Задержки повторной отправки ответа при сбое сети (FE-08): 1, 2, 4 с. */
export const ANSWER_RETRY_DELAYS_MS = [1000, 2000, 4000];

export interface PlayerState {
  attemptId: number;
  queue: AttemptItem[];
  /** Блоки знакомства, карточки которых уже показаны. */
  shownBlocks: Set<number>;
  progress: { answered: number; total: number };
}

/**
 * Начальное состояние из попытки сервера (источник истины). Блоки, в которых уже есть ответы,
 * считаются показанными — при восстановлении урока карточки не повторяются.
 */
export function initialState(attempt: Attempt): PlayerState {
  const answeredIds = new Set(attempt.answered.map((a) => a.item_id));
  const shownBlocks = new Set<number>();
  for (const a of attempt.answered) if (a.block !== null) shownBlocks.add(a.block);
  return {
    attemptId: attempt.attempt_id,
    queue: attempt.items
      .filter((i) => !answeredIds.has(i.item_id))
      .sort((a, b) => a.position - b.position),
    shownBlocks,
    progress: attempt.progress,
  };
}

/** Карточки, которые нужно показать перед текущим заданием (или пусто). */
export function pendingIntro(state: PlayerState, cards: IntroCard[]): IntroCard[] {
  const current = state.queue[0];
  if (!current || current.block === null || state.shownBlocks.has(current.block)) return [];
  return cards.filter((c) => c.block === current.block);
}

export function markIntroShown(state: PlayerState, block: number): PlayerState {
  return { ...state, shownBlocks: new Set([...state.shownBlocks, block]) };
}

/** Переход к следующему заданию; повтор ошибки добавляется в конец очереди (FE-08). */
export function advance(
  state: PlayerState,
  retryItem: AttemptItem | null,
  progress: { answered: number; total: number },
): PlayerState {
  const [, ...rest] = state.queue;
  const queue =
    retryItem && !rest.some((i) => i.item_id === retryItem.item_id) ? [...rest, retryItem] : rest;
  return { ...state, queue, progress };
}

/** Собранное предложение: слова через пробел, первая буква заглавная (методист, word_order). */
export function sentenceFromTokens(tokens: string[]): string {
  const text = tokens.join(' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Повтор асинхронной операции с задержками; последняя ошибка пробрасывается. */
export async function withRetry<T>(
  fn: () => Promise<T>,
  shouldRetry: (error: unknown) => boolean,
  delays = ANSWER_RETRY_DELAYS_MS,
  sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms)),
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (error) {
      if (attempt >= delays.length || !shouldRetry(error)) throw error;
      await sleep(delays[attempt] as number);
    }
  }
}
