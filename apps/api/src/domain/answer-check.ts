import { type ItemType, normalizeAnswer } from '@english-bot/api-contract';

/**
 * Допуск одной опечатки — только в fill_gap (решение методиста, docs/methodology.md, п. i):
 * в spell_letters буквы даны, в грамматике ошибка в форме слова и есть предмет проверки.
 */
export const TYPO_TOLERANT_TYPES: readonly ItemType[] = ['fill_gap'];
/** Опечатка прощается, только если правильный ответ длиннее 4 букв. */
export const TYPO_MIN_LENGTH = 5;

export interface CheckResult {
  isCorrect: boolean;
  /** Ответ засчитан с опечаткой: клиент показывает «Почти!» и правильное написание, FSRS — Hard. */
  withTypo: boolean;
}

/**
 * Сравнение с любым из допустимых ответов после нормализации (BE-11).
 * `isKnownWord` — проверка, что введено другое существующее слово (form/from, eat/eats):
 * такое совпадение опечаткой не считается.
 */
export function checkAnswer(
  type: ItemType,
  answer: string,
  correctAnswers: readonly string[],
  isKnownWord: (normalized: string) => boolean = () => false,
): CheckResult {
  const given = normalizeAnswer(answer);
  const normalized = correctAnswers.map(normalizeAnswer);
  if (normalized.includes(given)) return { isCorrect: true, withTypo: false };
  if (TYPO_TOLERANT_TYPES.includes(type) && given.length > 0 && !isKnownWord(given)) {
    const close = normalized.some(
      (c) => c.length >= TYPO_MIN_LENGTH && editDistance(c, given) <= 1,
    );
    if (close) return { isCorrect: true, withTypo: true };
  }
  return { isCorrect: false, withTypo: false };
}

/**
 * Расстояние Дамерау — Левенштейна (вариант optimal string alignment): перестановка
 * соседних букв (recieve → receive) — одна правка.
 */
export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  const rows = a.length + 1;
  const cols = b.length + 1;
  const d: number[][] = Array.from({ length: rows }, (_, i) =>
    Array.from({ length: cols }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  const at = (i: number, j: number): number => (d[i] as number[])[j] as number;
  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let value = Math.min(at(i - 1, j) + 1, at(i, j - 1) + 1, at(i - 1, j - 1) + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        value = Math.min(value, at(i - 2, j - 2) + 1);
      }
      (d[i] as number[])[j] = value;
    }
  }
  return at(a.length, b.length);
}
