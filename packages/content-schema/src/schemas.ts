import { z } from 'zod';

/**
 * Уровни CEFR. A1–B2 — CEFR-J 1.5, C1–C2 — Octanove C1/C2 1.0 (ADR-0011): без них открытых
 * списков не хватает на словарь в 10 000 слов.
 */
export const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const;
export type Level = (typeof LEVELS)[number];

export const PARTS_OF_SPEECH = [
  'noun',
  'verb',
  'adjective',
  'adverb',
  'pronoun',
  'preposition',
  'conjunction',
  'determiner',
  'interjection',
  'numeral',
  'phrase',
] as const;
export type PartOfSpeech = (typeof PARTS_OF_SPEECH)[number];

/** Разделы грамматики в порядке курса (ADR-0011). Заголовки — в {@link GRAMMAR_SECTION_TITLES}. */
export const GRAMMAR_SECTIONS = [
  'basics',
  'tenses',
  'modals',
  'nouns',
  'pronouns',
  'adjectives',
  'prepositions',
  'verb-patterns',
  'passive',
  'conditionals',
  'reported-speech',
  'clauses',
  'word-formation',
  'advanced',
  'phrasal-verbs',
] as const;
export type GrammarSectionType = (typeof GRAMMAR_SECTIONS)[number];

export const GRAMMAR_SECTION_TITLES: Record<GrammarSectionType, string> = {
  basics: 'Основы: to be, вопросы, порядок слов',
  tenses: 'Времена',
  modals: 'Модальные глаголы',
  nouns: 'Существительные и артикли',
  pronouns: 'Местоимения и определители',
  adjectives: 'Прилагательные и наречия',
  prepositions: 'Предлоги',
  'verb-patterns': 'Инфинитив и герундий',
  passive: 'Страдательный залог',
  conditionals: 'Условные предложения',
  'reported-speech': 'Косвенная речь',
  clauses: 'Сложные предложения и связки',
  'word-formation': 'Словообразование и трудные слова',
  advanced: 'Продвинутые конструкции',
  'phrasal-verbs': 'Фразовые глаголы',
};

export const GRAMMAR_EXERCISE_TYPES = [
  'choose_form',
  'word_order',
  'find_error',
  'translate_choice',
] as const;
export type GrammarExerciseType = (typeof GRAMMAR_EXERCISE_TYPES)[number];

export const PLACEMENT_TYPES = ['choose_form', 'translate_choice'] as const;

export const CONTENT_TYPES = ['topics', 'words', 'grammar', 'placement'] as const;
export type ContentType = (typeof CONTENT_TYPES)[number];

export const MIN_EXERCISES_PER_LESSON = 10;
export const MAX_EXAMPLE_WORDS = 12;

const nonEmpty = z.string().trim().min(1);

/** Блок атрибуции (ТЗ 16.2). Отсутствие обязательных полей — ошибка ATTRIBUTION_MISSING. */
export const sourceSchema = z.strictObject({
  name: nonEmpty,
  license: nonEmpty,
  author: nonEmpty.nullable().optional(),
  url: nonEmpty,
});
export type ContentSource = z.infer<typeof sourceSchema>;

export const exampleSchema = z.strictObject({
  text_en: nonEmpty.refine((s) => countWords(s) <= MAX_EXAMPLE_WORDS, {
    message: `Пример длиннее ${MAX_EXAMPLE_WORDS} слов`,
  }),
  text_ru: nonEmpty,
  source: sourceSchema,
});

export const wordSchema = z
  .strictObject({
    key: nonEmpty,
    text_en: nonEmpty,
    ipa: nonEmpty,
    translations_ru: z.array(nonEmpty).min(1).max(3),
    part_of_speech: z.enum(PARTS_OF_SPEECH),
    level: z.enum(LEVELS, { message: 'Допустимо A1, A2, B1, B2, C1, C2' }),
    frequency_rank: z.number().int().positive(),
    image_url: z.url().nullable().optional(),
    audio_url: z.url().nullable().optional(),
    source: sourceSchema,
    examples: z.array(exampleSchema).min(1).max(2),
  })
  .superRefine((w, ctx) => {
    const expected = wordKey(w.text_en, w.part_of_speech);
    if (w.key !== expected) {
      ctx.addIssue({
        code: 'custom',
        path: ['key'],
        message: `Ключ должен быть "${expected}"`,
      });
    }
  });
export type WordItem = z.infer<typeof wordSchema>;

const slugSchema = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'slug: латиница в нижнем регистре, цифры и дефис');

export const topicSchema = z.strictObject({
  slug: slugSchema,
  title_ru: nonEmpty.max(60),
  description_ru: nonEmpty.max(200),
  icon: nonEmpty.max(32),
  level: z.enum(LEVELS, { message: 'Допустимо A1, A2, B1, B2, C1, C2' }),
  sort_order: z.number().int().nonnegative(),
  is_published: z.boolean(),
  words: z.array(nonEmpty).min(1),
});
export type TopicItem = z.infer<typeof topicSchema>;

const baseExercise = z.strictObject({
  key: nonEmpty,
  type: z.enum(GRAMMAR_EXERCISE_TYPES),
  prompt: nonEmpty,
  options: z.array(nonEmpty).min(2).max(20),
  answers: z.array(nonEmpty).min(1),
  explanation: nonEmpty,
  rule_anchor: z.string().regex(/^[a-z0-9-]+$/, 'rule_anchor: латиница, цифры, дефис'),
});

export const grammarExerciseSchema = baseExercise.superRefine((ex, ctx) => {
  for (const issue of exerciseInvariantIssues(ex)) ctx.addIssue({ code: 'custom', ...issue });
});
export type GrammarExerciseItem = z.infer<typeof grammarExerciseSchema>;

export const grammarLessonSchema = z
  .strictObject({
    section: z.enum(GRAMMAR_SECTIONS),
    slug: slugSchema,
    title: nonEmpty.max(80),
    level: z.enum(LEVELS, { message: 'Допустимо A1, A2, B1, B2, C1, C2' }),
    sort_order: z.number().int().positive(),
    is_comparison: z.boolean(),
    section_cheatsheet_md: nonEmpty.optional(),
    theory_md: nonEmpty,
    exercises: z.array(grammarExerciseSchema).min(MIN_EXERCISES_PER_LESSON, {
      message: `В уроке должно быть не менее ${MIN_EXERCISES_PER_LESSON} упражнений`,
    }),
  })
  .superRefine((lesson, ctx) => {
    const anchors = extractAnchors(lesson.theory_md);
    const keys = new Set<string>();
    lesson.exercises.forEach((ex, i) => {
      if (!anchors.has(ex.rule_anchor)) {
        ctx.addIssue({
          code: 'custom',
          path: ['exercises', i, 'rule_anchor'],
          message: `Якорь "${ex.rule_anchor}" не найден в theory_md`,
        });
      }
      if (keys.has(ex.key)) {
        ctx.addIssue({
          code: 'custom',
          path: ['exercises', i, 'key'],
          message: `Повторяющийся ключ упражнения "${ex.key}"`,
        });
      }
      keys.add(ex.key);
    });
    if (/<\s*[a-z]/i.test(lesson.theory_md)) {
      ctx.addIssue({
        code: 'custom',
        path: ['theory_md'],
        message: 'HTML в theory_md запрещён',
      });
    }
  });
export type GrammarLessonItem = z.infer<typeof grammarLessonSchema>;

export const placementQuestionSchema = z
  .strictObject({
    key: nonEmpty,
    level: z.enum(['A1', 'A2', 'B1'], { message: 'Допустимо A1, A2, B1' }),
    type: z.enum(PLACEMENT_TYPES),
    prompt: nonEmpty,
    options: z.array(nonEmpty).min(2).max(6),
    answers: z.array(nonEmpty).length(1),
    explanation: nonEmpty,
  })
  .superRefine((q, ctx) => {
    if (!q.options.includes(q.answers[0] as string)) {
      ctx.addIssue({
        code: 'custom',
        path: ['answers'],
        message: 'Ответ должен быть среди options',
      });
    }
  });
export type PlacementItem = z.infer<typeof placementQuestionSchema>;

export const itemSchemas = {
  topics: topicSchema,
  words: wordSchema,
  grammar: grammarLessonSchema,
  placement: placementQuestionSchema,
} as const;

export type ItemOf<T extends ContentType> = z.infer<(typeof itemSchemas)[T]>;

// ---------------------------------------------------------------------------------------------
// Вспомогательные функции
// ---------------------------------------------------------------------------------------------

export function wordKey(textEn: string, partOfSpeech: string): string {
  return `${textEn}#${partOfSpeech}`;
}

export function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

/** Извлекает якоря вида `{#anchor}` из Markdown-теории. */
export function extractAnchors(markdown: string): Set<string> {
  const anchors = new Set<string>();
  for (const m of markdown.matchAll(/\{#([a-z0-9-]+)\}/g)) anchors.add(m[1] as string);
  return anchors;
}

interface InvariantIssue {
  path: (string | number)[];
  message: string;
}

/** Проверяет инварианты типов упражнений (docs/content-format). */
export function exerciseInvariantIssues(ex: {
  type: GrammarExerciseType;
  options: string[];
  answers: string[];
}): InvariantIssue[] {
  const issues: InvariantIssue[] = [];
  const [answer] = ex.answers;
  switch (ex.type) {
    case 'choose_form':
    case 'translate_choice':
      if (ex.options.length > 4 || ex.options.length < 3) {
        issues.push({ path: ['options'], message: 'Нужно 3–4 варианта ответа' });
      }
      if (ex.answers.length !== 1 || !ex.options.includes(answer as string)) {
        issues.push({ path: ['answers'], message: 'Ровно один ответ из options' });
      }
      if (new Set(ex.options).size !== ex.options.length) {
        issues.push({ path: ['options'], message: 'Варианты ответа повторяются' });
      }
      break;
    case 'word_order': {
      const tokens = (answer ?? '').split(' ');
      if (ex.answers.length !== 1 || !sameMultiset(tokens, ex.options)) {
        issues.push({
          path: ['answers'],
          message: 'Ответ должен состоять ровно из слов options через пробел',
        });
      }
      break;
    }
    case 'find_error':
      if (ex.answers.length !== 1 || ex.options.filter((o) => o === answer).length !== 1) {
        issues.push({
          path: ['answers'],
          message: 'Ошибочное слово должно встречаться в options ровно один раз',
        });
      }
      break;
  }
  return issues;
}

function sameMultiset(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const sortedA = [...a].sort();
  const sortedB = [...b].sort();
  return sortedA.every((v, i) => v === sortedB[i]);
}
