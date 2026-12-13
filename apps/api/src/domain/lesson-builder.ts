import {
  type ItemPayload,
  type ItemType,
  type Level,
  LEVELS,
  normalizeAnswer,
  PRODUCTION_TYPES,
  RECOGNITION_TYPES,
} from '@english-bot/api-contract';
import { type Rng, defaultRng, shuffle } from './rng';

export interface LessonWord {
  id: number;
  text_en: string;
  translations_ru: string[];
  part_of_speech: string;
  level: Level;
  audio_url: string | null;
  example: { text_en: string; text_ru: string; audio_url: string | null } | null;
}

export interface DistractorWord {
  id: number;
  text_en: string;
  translation: string;
  part_of_speech: string;
  level: Level;
}

export interface GrammarExercise {
  id: number;
  lesson_id: number;
  type: 'choose_form' | 'word_order' | 'find_error' | 'translate_choice';
  prompt: string;
  options: string[];
  answers: string[];
  explanation: string;
  rule_anchor: string | null;
}

export interface GeneratedItem {
  type: ItemType;
  wordId: number | null;
  exerciseId: number | null;
  lessonId: number | null;
  payload: ItemPayload;
  correctAnswers: string[];
  explanation: string | null;
  ruleAnchor: string | null;
  isRetry: boolean;
  /**
   * Блок знакомства (методист, п. c): клиент показывает карточки слов блока перед первым
   * заданием этого блока. null — задание вне блоков (воспроизведение, повторение, грамматика).
   */
  block: number | null;
}

type RecognitionType = (typeof RECOGNITION_TYPES)[number];
type ProductionType = (typeof PRODUCTION_TYPES)[number];

const DISTRACTOR_COUNT = 3;
/** Размер блока знакомства со словами (методист, п. c). */
export const INTRO_BLOCK_SIZE = 5;

/** Номер блока знакомства для слова по его позиции в уроке. */
export function introBlock(index: number): number {
  return Math.floor(index / INTRO_BLOCK_SIZE);
}

/**
 * Урок слов (BE-10): для каждого слова задание на узнавание (по кругу choice_en_ru,
 * choice_ru_en, listening) и на воспроизведение (spell_letters / fill_gap).
 * Сначала все задания узнавания, затем воспроизведения. Узнавание идёт блоками по 5 слов
 * (карточки блока → его задания), внутри блока и среди заданий воспроизведения — случайный порядок.
 */
export function buildWordsLesson(
  words: readonly LessonWord[],
  pool: readonly DistractorWord[],
  rng: Rng = defaultRng,
): GeneratedItem[] {
  const recognition: GeneratedItem[] = [];
  for (let start = 0; start < words.length; start += INTRO_BLOCK_SIZE) {
    const block = words.slice(start, start + INTRO_BLOCK_SIZE).map((w, i) => ({
      ...makeWordItem(w, recognitionType(w, start + i), pool, rng),
      block: introBlock(start),
    }));
    recognition.push(...shuffle(block, rng));
  }
  const production = words.map((w, i) => makeWordItem(w, productionType(w, i), pool, rng));
  return [...recognition, ...shuffle(production, rng)];
}

/**
 * Повторение (BE-10, ТЗ 15.4): одно задание на слово; узнавание, если слово ещё нестабильно
 * (stability < 3 дней) или точность пользователя за 7 дней < 60%, иначе воспроизведение.
 */
export function buildReviewLesson(
  words: readonly (LessonWord & { stability: number })[],
  pool: readonly DistractorWord[],
  accuracy7d: number | null,
  rng: Rng = defaultRng,
): GeneratedItem[] {
  const weak = accuracy7d !== null && accuracy7d < 0.6;
  return words.map((w, i) => {
    const type = weak || w.stability < 3 ? recognitionType(w, i) : productionType(w, i);
    return makeWordItem(w, type, pool, rng);
  });
}

/** Повтор слова после ошибки: задание другого типа (US-02, BE-11). */
export function buildRetryItem(
  word: LessonWord,
  failedType: ItemType,
  pool: readonly DistractorWord[],
  rng: Rng = defaultRng,
): GeneratedItem {
  const candidates = ([...RECOGNITION_TYPES, ...PRODUCTION_TYPES] as ItemType[]).filter(
    (t) => t !== failedType && isApplicable(word, t),
  );
  const isRecognition = (RECOGNITION_TYPES as readonly ItemType[]).includes(failedType);
  const sameGroup = candidates.filter(
    (t) => (RECOGNITION_TYPES as readonly ItemType[]).includes(t) === isRecognition,
  );
  const type = (sameGroup[0] ?? candidates[0] ?? 'choice_en_ru') as
    RecognitionType | ProductionType;
  return { ...makeWordItem(word, type, pool, rng), isRetry: true };
}

export function buildGrammarItems(
  exercises: readonly GrammarExercise[],
  rng: Rng = defaultRng,
): GeneratedItem[] {
  return exercises.map((ex) => grammarItem(ex, rng));
}

/** Состав урока грамматики по типам (методист, п. e): 3 + 3 + 2 + 2 = 10. */
export const GRAMMAR_TYPE_QUOTA: Record<GrammarExercise['type'], number> = {
  choose_form: 3,
  word_order: 3,
  find_error: 2,
  translate_choice: 2,
};

/**
 * 10 упражнений урока (BE-10) по квотам типов; сначала те, которых не было в прошлых
 * попытках (`seenIds`). Нехватку одного типа добирают другие.
 */
export function pickLessonExercises<T extends { id: number; type: string }>(
  pool: readonly T[],
  count = 10,
  rng: Rng = defaultRng,
  seenIds: ReadonlySet<number> = new Set(),
): T[] {
  const ordered = [
    ...shuffle(
      pool.filter((e) => !seenIds.has(e.id)),
      rng,
    ),
    ...shuffle(
      pool.filter((e) => seenIds.has(e.id)),
      rng,
    ),
  ];
  const picked: T[] = [];
  const used = new Set<number>();
  for (const [type, quota] of Object.entries(GRAMMAR_TYPE_QUOTA)) {
    for (const ex of ordered.filter((e) => e.type === type).slice(0, quota)) {
      if (picked.length < count) {
        picked.push(ex);
        used.add(ex.id);
      }
    }
  }
  for (const ex of ordered) {
    if (picked.length >= count) break;
    if (!used.has(ex.id)) {
      picked.push(ex);
      used.add(ex.id);
    }
  }
  return shuffle(picked, rng);
}

/** Не больше упражнений из одного урока в смешанной практике (методист, п. e). */
export const MIXED_PER_LESSON_CAP = 4;

/**
 * Смешанная практика (BE-10, ТЗ 15.1 «чередование»): упражнения из пройденных уроков
 * вперемешку, минимум из 3 разных уроков, если их ≥ 3, не больше 4 из одного урока
 * (если уроков мало — ограничение снимается, чтобы набрать 10). Выбор по кругу; уроки из
 * `priority` (слабые — с меньшей точностью) идут первыми.
 */
export function pickMixedExercises<T extends { lesson_id: number }>(
  pool: readonly T[],
  count = 10,
  rng: Rng = defaultRng,
  priority: readonly number[] = [],
): T[] {
  const byLesson = new Map<number, T[]>();
  for (const ex of shuffle(pool, rng)) {
    const list = byLesson.get(ex.lesson_id) ?? [];
    list.push(ex);
    byLesson.set(ex.lesson_id, list);
  }
  const rank = (id: number) => {
    const i = priority.indexOf(id);
    return i === -1 ? priority.length : i;
  };
  const lessons = shuffle([...byLesson.keys()], rng).sort((a, b) => rank(a) - rank(b));
  const queues = lessons.map((id) => byLesson.get(id) as T[]);
  const cap =
    lessons.length * MIXED_PER_LESSON_CAP >= count
      ? MIXED_PER_LESSON_CAP
      : Number.POSITIVE_INFINITY;
  const taken = new Map<T[], number>();
  const picked: T[] = [];
  let progress = true;
  while (picked.length < count && progress) {
    progress = false;
    for (const q of queues) {
      if ((taken.get(q) ?? 0) >= cap) continue;
      const next = q.shift();
      if (!next) continue;
      picked.push(next);
      taken.set(q, (taken.get(q) ?? 0) + 1);
      progress = true;
      if (picked.length === count) break;
    }
  }
  return shuffle(picked, rng);
}

/**
 * Дистракторы (BE-10): 3 слова той же части речи и уровня ≤ уровня слова с другим переводом.
 * Если таких не хватает — добираются из остальных слов с другим переводом.
 */
export function pickDistractors(
  word: LessonWord,
  pool: readonly DistractorWord[],
  rng: Rng = defaultRng,
): DistractorWord[] {
  const own = new Set(word.translations_ru.map(normalizeAnswer));
  const ownText = normalizeAnswer(word.text_en);
  const seenTranslations = new Set<string>();
  const seenTexts = new Set<string>();
  const valid = shuffle(pool, rng).filter((d) => {
    const t = normalizeAnswer(d.translation);
    const e = normalizeAnswer(d.text_en);
    if (d.id === word.id || own.has(t) || e === ownText) return false;
    if (seenTranslations.has(t) || seenTexts.has(e)) return false;
    seenTranslations.add(t);
    seenTexts.add(e);
    return true;
  });
  const maxLevel = LEVELS.indexOf(word.level);
  const preferred = valid.filter(
    (d) => d.part_of_speech === word.part_of_speech && LEVELS.indexOf(d.level) <= maxLevel,
  );
  const rest = valid.filter((d) => !preferred.includes(d));
  return [...preferred, ...rest].slice(0, DISTRACTOR_COUNT);
}

/** Находит словоформу изучаемого слова в примере (apple → apples, go → goes). */
export function findWordForm(sentence: string, word: string): string | null {
  if (word.includes(' ')) {
    const idx = sentence.toLowerCase().indexOf(word.toLowerCase());
    return idx >= 0 ? sentence.slice(idx, idx + word.length) : null;
  }
  const base = word.toLowerCase();
  const stem = base.replace(/e$/, '').replace(/y$/, '');
  const tokens = sentence.match(/[A-Za-z']+/g) ?? [];
  const exact = tokens.find((t) => t.toLowerCase() === base);
  if (exact) return exact;
  return (
    tokens.find((t) => {
      const lower = t.toLowerCase();
      return (
        lower.startsWith(stem) && lower.length - base.length <= 3 && lower.length >= base.length - 1
      );
    }) ?? null
  );
}

// ---------------------------------------------------------------------------------------------

function recognitionType(word: LessonWord, index: number): RecognitionType {
  const cycle: RecognitionType[] = ['choice_en_ru', 'choice_ru_en', 'listening'];
  const type = cycle[index % cycle.length] as RecognitionType;
  return isApplicable(word, type) ? type : 'choice_en_ru';
}

/**
 * Тип задания на воспроизведение. Если ни сборка из букв, ни пропуск в примере неприменимы
 * (длинное слово или фраза без примера), используется choice_ru_en — ближайшее к воспроизведению
 * задание на выбор английского слова по переводу.
 */
function productionType(word: LessonWord, index: number): ProductionType | 'choice_ru_en' {
  const preferred: ProductionType = index % 2 === 0 ? 'spell_letters' : 'fill_gap';
  if (isApplicable(word, preferred)) return preferred;
  const other: ProductionType = preferred === 'spell_letters' ? 'fill_gap' : 'spell_letters';
  return isApplicable(word, other) ? other : 'choice_ru_en';
}

function isApplicable(word: LessonWord, type: ItemType): boolean {
  switch (type) {
    case 'listening':
      return word.audio_url !== null;
    case 'fill_gap':
      return word.example !== null && findWordForm(word.example.text_en, word.text_en) !== null;
    case 'spell_letters':
      // Сборка из букв — для слов из 3–10 букв (методист, п. c).
      return /^[A-Za-z]{3,10}$/.test(word.text_en);
    case 'choice_en_ru':
    case 'choice_ru_en':
      return true;
    default:
      return false;
  }
}

function makeWordItem(
  word: LessonWord,
  type: ItemType,
  pool: readonly DistractorWord[],
  rng: Rng,
): GeneratedItem {
  const base = {
    type,
    wordId: word.id,
    exerciseId: null,
    lessonId: null,
    explanation: null,
    ruleAnchor: null,
    isRetry: false,
    block: null,
  };
  const translation = word.translations_ru[0] as string;
  const distractors = pickDistractors(word, pool, rng);
  switch (type) {
    case 'choice_en_ru':
      return {
        ...base,
        payload: {
          prompt: word.text_en,
          audio_url: word.audio_url,
          options: shuffle([translation, ...distractors.map((d) => d.translation)], rng),
        },
        correctAnswers: [...word.translations_ru],
      };
    case 'choice_ru_en':
    case 'listening':
      return {
        ...base,
        payload: {
          prompt: type === 'listening' ? null : translation,
          audio_url: type === 'listening' ? word.audio_url : null,
          options: shuffle([word.text_en, ...distractors.map((d) => d.text_en)], rng),
        },
        correctAnswers: [word.text_en],
      };
    case 'spell_letters':
      return {
        ...base,
        payload: { prompt: translation, letters: shuffleLetters(word.text_en, rng) },
        correctAnswers: [word.text_en],
      };
    case 'fill_gap': {
      const example = word.example as NonNullable<LessonWord['example']>;
      const form = findWordForm(example.text_en, word.text_en) as string;
      const idx = example.text_en.indexOf(form);
      const gapped = `${example.text_en.slice(0, idx)}___${example.text_en.slice(idx + form.length)}`;
      return {
        ...base,
        payload: { prompt: gapped, hint: example.text_ru },
        correctAnswers: unique([form, word.text_en]),
      };
    }
    default:
      throw new Error(`Тип ${type} не применим к слову`);
  }
}

function grammarItem(ex: GrammarExercise, rng: Rng): GeneratedItem {
  const base = {
    type: ex.type,
    wordId: null,
    exerciseId: ex.id,
    lessonId: ex.lesson_id,
    correctAnswers: ex.answers,
    explanation: ex.explanation,
    ruleAnchor: ex.rule_anchor,
    isRetry: false,
    block: null,
  };
  switch (ex.type) {
    case 'choose_form':
    case 'translate_choice':
      return { ...base, payload: { prompt: ex.prompt, options: shuffle(ex.options, rng) } };
    case 'word_order':
      return {
        ...base,
        payload: {
          prompt: ex.prompt,
          tokens: shuffleNotSolved(ex.options, ex.answers[0] ?? '', rng),
        },
      };
    case 'find_error':
      return { ...base, payload: { prompt: ex.prompt, tokens: ex.options } };
  }
}

function shuffleLetters(text: string, rng: Rng): string[] {
  const letters = [...text.toLowerCase()];
  return shuffleNotSolved(letters, letters.join(''), rng, '');
}

/** Перемешивает, избегая (по возможности) исходного правильного порядка. */
function shuffleNotSolved(items: readonly string[], solved: string, rng: Rng, sep = ' '): string[] {
  let out = shuffle(items, rng);
  for (let i = 0; i < 5 && out.join(sep) === solved && new Set(items).size > 1; i++) {
    out = shuffle(items, rng);
  }
  return out;
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}
