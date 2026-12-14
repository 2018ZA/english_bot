import type { PartOfSpeech } from '@english-bot/content-schema';

/** Части речи kaikki.org (wiktextract) → части речи формата CNT-01. */
const KAIKKI_POS: Record<string, PartOfSpeech> = {
  noun: 'noun',
  verb: 'verb',
  adj: 'adjective',
  adv: 'adverb',
  pron: 'pronoun',
  prep: 'preposition',
  conj: 'conjunction',
  det: 'determiner',
  article: 'determiner',
  intj: 'interjection',
  num: 'numeral',
  phrase: 'phrase',
};

interface KaikkiTranslation {
  code?: string;
  lang_code?: string;
  word?: string;
}

interface KaikkiSound {
  ipa?: string;
  tags?: string[];
}

/** Поля записи wiktextract, которые использует пайплайн. Остальные игнорируются. */
export interface KaikkiRecord {
  word?: string;
  pos?: string;
  lang_code?: string;
  sounds?: KaikkiSound[];
  translations?: KaikkiTranslation[];
  senses?: { translations?: KaikkiTranslation[] }[];
}

export interface DictEntry {
  ipa: string | null;
  translations: string[];
  /** Ссылка на статью Wiktionary для атрибуции (CC BY-SA 4.0). */
  url: string;
}

export const MAX_TRANSLATIONS = 3;

const UK_TAGS = new Set(['UK', 'Received-Pronunciation', 'British']);
const US_TAGS = new Set(['US', 'General-American']);

/**
 * Первая британская транскрипция, иначе первая общая (без пометки региона), иначе null (CNT-02).
 * Американская транскрипция не подходит: слово уйдёт на проверку.
 */
export function pickIpa(sounds: KaikkiSound[] | undefined): string | null {
  const withIpa = (sounds ?? []).filter((s) => typeof s.ipa === 'string' && s.ipa.trim());
  const uk = withIpa.find((s) => s.tags?.some((t) => UK_TAGS.has(t)));
  if (uk) return normalizeIpa(uk.ipa as string);
  const general = withIpa.find((s) => !s.tags?.some((t) => US_TAGS.has(t)));
  return general ? normalizeIpa(general.ipa as string) : null;
}

/** Wiktionary пишет фонемную запись в `/…/`, фонетическую — в `[…]`. Приводим к `/…/`. */
export function normalizeIpa(ipa: string): string {
  const core = ipa
    .trim()
    .replace(/^[/[]/, '')
    .replace(/[/\]]$/, '');
  return `/${core}/`;
}

/** Переводы на русский: сначала из значений по порядку, потом общие; 1–3 уникальных. */
export function pickTranslations(record: KaikkiRecord): string[] {
  const all = [
    ...(record.senses ?? []).flatMap((s) => s.translations ?? []),
    ...(record.translations ?? []),
  ];
  const result: string[] = [];
  for (const t of all) {
    if ((t.code ?? t.lang_code) !== 'ru' || !t.word) continue;
    const word = t.word.trim();
    if (word && !result.includes(word)) result.push(word);
    if (result.length === MAX_TRANSLATIONS) break;
  }
  return result;
}

export function wiktionaryUrl(word: string): string {
  return `https://en.wiktionary.org/wiki/${encodeURIComponent(word.replace(/ /g, '_'))}`;
}

export function dictKey(word: string, pos: PartOfSpeech): string {
  return `${word.toLowerCase()}#${pos}`;
}

/**
 * Строит индекс «слово + часть речи» по строкам JSONL. Если у пары несколько статей
 * (омонимы), берётся первая с переводом; IPA добирается из следующих.
 * `wanted` ограничивает индекс словами CEFR-J, чтобы не держать в памяти весь дамп.
 */
export async function buildDictIndex(
  lines: AsyncIterable<string> | Iterable<string>,
  wanted: Set<string>,
): Promise<{ index: Map<string, DictEntry>; badLines: number }> {
  const index = new Map<string, DictEntry>();
  let badLines = 0;
  for await (const line of lines) {
    if (!line.trim()) continue;
    let record: KaikkiRecord;
    try {
      record = JSON.parse(line) as KaikkiRecord;
    } catch {
      badLines++;
      continue;
    }
    if (record.lang_code && record.lang_code !== 'en') continue;
    const pos = record.pos ? KAIKKI_POS[record.pos] : undefined;
    if (!record.word || !pos) continue;
    const key = dictKey(record.word, pos);
    if (!wanted.has(key)) continue;

    const translations = pickTranslations(record);
    const ipa = pickIpa(record.sounds);
    const existing = index.get(key);
    if (!existing) {
      index.set(key, { ipa, translations, url: wiktionaryUrl(record.word) });
    } else {
      if (existing.translations.length === 0 && translations.length > 0) {
        existing.translations = translations;
      }
      existing.ipa ??= ipa;
    }
  }
  return { index, badLines };
}
