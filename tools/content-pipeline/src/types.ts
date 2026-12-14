import type { ContentSource, Level, PartOfSpeech, WordItem } from '@english-bot/content-schema';

/** Флаги рабочего файла: запись нельзя импортировать, пока флаг не снят методистом. */
export const DRAFT_FLAGS = ['needs_review', 'needs_example', 'no_translation', 'no_ipa'] as const;
export type DraftFlag = (typeof DRAFT_FLAGS)[number];

export interface DraftExample {
  text_en: string;
  text_ru: string;
  source: ContentSource;
}

/**
 * Черновик слова: формат CNT-01, но `ipa` и `examples` могут быть пустыми,
 * а `flags` перечисляет, что ещё нужно сделать перед импортом.
 */
export interface WordDraft {
  key: string;
  text_en: string;
  ipa: string;
  translations_ru: string[];
  part_of_speech: PartOfSpeech;
  level: Level;
  frequency_rank: number;
  image_url: string | null;
  audio_url: string | null;
  source: ContentSource;
  examples: DraftExample[];
  flags: DraftFlag[];
}

export type { ContentSource, Level, PartOfSpeech, WordItem };
