import { LEVELS, parseCsv, type Level, type PartOfSpeech } from '@english-bot/content-schema';

/** Слово CEFR-J Wordlist: заголовочная форма, часть речи, уровень и порядок внутри уровня. */
export interface CefrjEntry {
  headword: string;
  pos: PartOfSpeech;
  level: Level;
  /** Порядок слова внутри уровня в исходном списке (1, 2, …): ранг по умолчанию (CNT-02). */
  order: number;
}

/** Части речи CEFR-J → части речи формата CNT-01. Служебные `infinitive-to` пропускаются. */
const POS_MAP: Record<string, PartOfSpeech> = {
  noun: 'noun',
  verb: 'verb',
  'be-verb': 'verb',
  'do-verb': 'verb',
  'have-verb': 'verb',
  'modal auxiliary': 'verb',
  adjective: 'adjective',
  adverb: 'adverb',
  pronoun: 'pronoun',
  preposition: 'preposition',
  conjunction: 'conjunction',
  determiner: 'determiner',
  article: 'determiner',
  interjection: 'interjection',
  number: 'numeral',
};

export function mapCefrjPos(raw: string): PartOfSpeech | null {
  return POS_MAP[raw.trim().toLowerCase()] ?? null;
}

/** `a.m./A.M./am/AM` → `a.m.`: в словарь идёт первый вариант написания. */
export function primaryHeadword(raw: string): string {
  return (raw.split('/')[0] ?? '').trim();
}

export interface CefrjParseResult {
  entries: CefrjEntry[];
  /** Строки, пропущенные из-за уровня вне A1–B2 или служебной части речи. */
  skipped: number;
}

/**
 * Разбирает CSV CEFR-J 1.5 (колонки `headword`, `pos`, `CEFR`). Дубли «слово + часть речи»
 * (например, be-verb и verb) схлопываются: остаётся запись с меньшим уровнем.
 */
export function parseCefrj(csv: string): CefrjParseResult {
  const rows = parseCsv(csv);
  const byKey = new Map<string, CefrjEntry>();
  const perLevel = new Map<Level, number>();
  let skipped = 0;

  for (const { values } of rows) {
    const headword = primaryHeadword(values.headword ?? '');
    const pos = mapCefrjPos(values.pos ?? '');
    const level = (values.CEFR ?? values.cefr ?? '').trim().toUpperCase() as Level;
    if (!headword || !pos || !LEVELS.includes(level)) {
      skipped++;
      continue;
    }
    const key = `${headword.toLowerCase()}#${pos}`;
    const existing = byKey.get(key);
    if (existing && LEVELS.indexOf(existing.level) <= LEVELS.indexOf(level)) {
      skipped++;
      continue;
    }
    const order = (perLevel.get(level) ?? 0) + 1;
    perLevel.set(level, order);
    byKey.set(key, { headword, pos, level, order });
  }

  return { entries: [...byKey.values()], skipped };
}

/** Индекс «лемма → минимальный уровень» для фильтра примеров (CNT-03). */
export function levelIndex(entries: CefrjEntry[]): Map<string, Level> {
  const index = new Map<string, Level>();
  for (const e of entries) {
    const lemma = e.headword.toLowerCase();
    set(lemma, e.level);
  }
  // Части многословных единиц («according to») получают уровень единицы, если своего нет.
  for (const e of entries) {
    const parts = e.headword.toLowerCase().split(/\s+/);
    if (parts.length > 1) for (const part of parts) if (!index.has(part)) index.set(part, e.level);
  }
  return index;

  function set(lemma: string, level: Level): void {
    const current = index.get(lemma);
    if (!current || LEVELS.indexOf(level) < LEVELS.indexOf(current)) index.set(lemma, level);
  }
}
