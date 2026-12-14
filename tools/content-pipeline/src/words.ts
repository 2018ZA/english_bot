import { LEVELS, wordKey } from '@english-bot/content-schema';
import type { CefrjEntry } from './cefrj';
import { dictKey, type DictEntry, wiktionaryUrl } from './kaikki';
import type { DraftFlag, WordDraft } from './types';

export const WIKTIONARY_LICENSE = 'CC BY-SA 4.0';
export const WIKTIONARY_SOURCE_NAME = 'Wiktionary (kaikki.org)';
export const WIKTIONARY_AUTHOR = 'Wiktionary contributors';

export interface WordsReport {
  cefrj_version: string | null;
  kaikki_dump_date: string | null;
  total: number;
  matched: number;
  no_translation: number;
  no_ipa: number;
  needs_review: number;
}

export interface BuildWordsOptions {
  /** Частотный ранг из открытого списка (слово в нижнем регистре → ранг). Нет — порядок CEFR-J. */
  frequency?: Map<string, number>;
  cefrjVersion?: string | null;
  kaikkiDumpDate?: string | null;
}

/**
 * CNT-02: дополняет слова CEFR-J транскрипцией и переводами из Wiktionary.
 * Детерминирована: результат зависит только от входов, порядок — уровень, ранг, ключ.
 */
export function buildWords(
  entries: CefrjEntry[],
  dict: Map<string, DictEntry>,
  options: BuildWordsOptions = {},
): { items: WordDraft[]; report: WordsReport } {
  const report: WordsReport = {
    cefrj_version: options.cefrjVersion ?? null,
    kaikki_dump_date: options.kaikkiDumpDate ?? null,
    total: entries.length,
    matched: 0,
    no_translation: 0,
    no_ipa: 0,
    needs_review: 0,
  };

  const items = entries.map((entry): WordDraft => {
    const found = dict.get(dictKey(entry.headword, entry.pos));
    const flags: DraftFlag[] = [];
    if (found) report.matched++;
    if (!found || found.translations.length === 0) {
      flags.push('no_translation');
      report.no_translation++;
    }
    if (!found?.ipa) {
      flags.push('no_ipa');
      report.no_ipa++;
    }
    if (flags.length > 0) {
      flags.unshift('needs_review');
      report.needs_review++;
    }
    flags.push('needs_example');

    return {
      key: wordKey(entry.headword, entry.pos),
      text_en: entry.headword,
      ipa: found?.ipa ?? '',
      translations_ru: found?.translations ?? [],
      part_of_speech: entry.pos,
      level: entry.level,
      frequency_rank: options.frequency?.get(entry.headword.toLowerCase()) ?? entry.order,
      image_url: null,
      audio_url: null,
      source: {
        name: WIKTIONARY_SOURCE_NAME,
        license: WIKTIONARY_LICENSE,
        author: WIKTIONARY_AUTHOR,
        url: found?.url ?? wiktionaryUrl(entry.headword),
      },
      examples: [],
      flags,
    };
  });

  items.sort(
    (a, b) =>
      LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) ||
      a.frequency_rank - b.frequency_rank ||
      a.key.localeCompare(b.key, 'en'),
  );
  return { items, report };
}

/**
 * Частотный список: по слову в строке (ранг = номер строки) или `слово<TAB|пробел>ранг`.
 * Повторы игнорируются — остаётся первый (самый частый) ранг.
 */
export function parseFrequencyList(text: string): Map<string, number> {
  const ranks = new Map<string, number>();
  let line = 0;
  for (const raw of text.split(/\r?\n/)) {
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    line++;
    const [word, rank] = trimmed.split(/[\t ]+/);
    const parsed = Number(rank);
    const key = (word ?? '').toLowerCase();
    if (!ranks.has(key)) ranks.set(key, Number.isInteger(parsed) && parsed > 0 ? parsed : line);
  }
  return ranks;
}
