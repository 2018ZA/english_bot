import { z } from 'zod';
import { levelSchema } from './common';
import { GRAMMAR_SECTION_TYPES } from './constants';

export const wordStatusSchema = z.enum(['new', 'learning', 'learned']);
export type WordStatus = z.infer<typeof wordStatusSchema>;

export const topicsQuerySchema = z.strictObject({
  level: levelSchema.optional(),
  q: z.string().trim().min(2, 'Поиск — от 2 символов').max(60).optional(),
});

export const topicCardSchema = z.object({
  id: z.number().int(),
  slug: z.string(),
  title: z.string(),
  description: z.string(),
  icon: z.string(),
  level: levelSchema,
  words_total: z.number().int(),
  words_learned: z.number().int(),
  progress_pct: z.number().int(),
});
export type TopicCard = z.infer<typeof topicCardSchema>;

export const topicsResponseSchema = z.object({ items: z.array(topicCardSchema) });

export const topicWordSchema = z.object({
  id: z.number().int(),
  text_en: z.string(),
  ipa: z.string(),
  translations_ru: z.array(z.string()),
  part_of_speech: z.string(),
  level: levelSchema,
  audio_url: z.string().nullable(),
  status: wordStatusSchema,
});
export type TopicWord = z.infer<typeof topicWordSchema>;

export const topicDetailSchema = topicCardSchema.extend({
  words_new: z.number().int(),
  words: z.array(topicWordSchema),
});
export type TopicDetail = z.infer<typeof topicDetailSchema>;

export const sourcesResponseSchema = z.object({
  items: z.array(
    z.object({
      name: z.string(),
      what: z.string(),
      license: z.string(),
      citation: z.string().nullable(),
      url: z.string().nullable(),
    }),
  ),
});
export type SourcesResponse = z.infer<typeof sourcesResponseSchema>;

// --- Грамматика ---------------------------------------------------------------------------------

export const grammarSectionTypeSchema = z.enum(GRAMMAR_SECTION_TYPES);
export type GrammarSectionType = z.infer<typeof grammarSectionTypeSchema>;
export const lessonStatusSchema = z.enum(['not_started', 'failed', 'passed']);

export const grammarLessonCardSchema = z.object({
  id: z.number().int(),
  slug: z.string(),
  title: z.string(),
  level: levelSchema,
  is_comparison: z.boolean(),
  status: lessonStatusSchema,
  best_accuracy: z.number().nullable(),
});

export const grammarSectionsResponseSchema = z.object({
  sections: z.array(
    z.object({
      id: z.number().int(),
      type: grammarSectionTypeSchema,
      title: z.string(),
      lessons_total: z.number().int(),
      lessons_passed: z.number().int(),
      grammar_review_available: z.boolean(),
      lessons: z.array(grammarLessonCardSchema),
    }),
  ),
});
export type GrammarSectionsResponse = z.infer<typeof grammarSectionsResponseSchema>;

export const grammarLessonResponseSchema = z.object({
  id: z.number().int(),
  slug: z.string(),
  title: z.string(),
  section: grammarSectionTypeSchema,
  level: levelSchema,
  is_comparison: z.boolean(),
  theory_md: z.string(),
  exercises_count: z.number().int(),
  status: lessonStatusSchema,
  best_accuracy: z.number().nullable(),
});
export type GrammarLessonResponse = z.infer<typeof grammarLessonResponseSchema>;

export const cheatsheetQuerySchema = z.strictObject({ section: grammarSectionTypeSchema });
export const cheatsheetResponseSchema = z.object({
  section: grammarSectionTypeSchema,
  title: z.string(),
  cheatsheet_md: z.string(),
});
export type CheatsheetResponse = z.infer<typeof cheatsheetResponseSchema>;
