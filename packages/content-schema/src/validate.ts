import { type z } from 'zod';
import { parseCsv, type CsvRow } from './csv';
import {
  CONTENT_TYPES,
  type ContentType,
  type ItemOf,
  type Level,
  LEVELS,
  itemSchemas,
} from './schemas';

export type ContentErrorCode = 'VALIDATION_ERROR' | 'ATTRIBUTION_MISSING';

export interface ContentError {
  /** Номер записи: для JSON — порядковый номер элемента (с 1), для CSV — номер строки файла. */
  row: number;
  field: string;
  code: ContentErrorCode;
  message: string;
}

export interface ParsedContent<T extends ContentType> {
  type: T;
  items: { row: number; item: ItemOf<T> }[];
  errors: ContentError[];
}

export function isContentType(value: string): value is ContentType {
  return (CONTENT_TYPES as readonly string[]).includes(value);
}

/**
 * Разбирает и валидирует файл контента одного типа.
 * Формат определяется по имени файла (.csv / .json); CSV допустим только для words и topics.
 */
export function parseContentFile<T extends ContentType>(
  type: T,
  fileName: string,
  content: string,
): ParsedContent<T> {
  const isCsv = fileName.toLowerCase().endsWith('.csv');
  if (isCsv && type !== 'words' && type !== 'topics') {
    return fail(type, 0, 'file', `CSV поддерживается только для words и topics`);
  }

  let raw: { row: number; value: unknown }[];
  try {
    raw = isCsv ? csvToRaw(type, parseCsv(content)) : jsonToRaw(type, content);
  } catch (e) {
    return fail(type, 0, 'file', (e as Error).message);
  }

  const result: ParsedContent<T> = { type, items: [], errors: [] };
  const schema = itemSchemas[type] as unknown as z.ZodType<ItemOf<T>>;
  for (const { row, value } of raw) {
    const parsed = schema.safeParse(value);
    if (parsed.success) {
      result.items.push({ row, item: parsed.data });
    } else {
      for (const issue of parsed.error.issues) {
        result.errors.push(toContentError(row, issue.path, issue.message));
      }
    }
  }
  result.errors.push(...duplicateKeyErrors(type, result.items));
  if (type === 'grammar') {
    result.errors.push(
      ...grammarFileErrors(result.items as { row: number; item: ItemOf<'grammar'> }[]),
    );
  }
  return result;
}

/** Естественный ключ записи (повторный импорт обновляет запись с тем же ключом). */
export function naturalKey<T extends ContentType>(type: T, item: ItemOf<T>): string {
  switch (type) {
    case 'words':
    case 'placement':
      return (item as ItemOf<'words'> | ItemOf<'placement'>).key;
    case 'topics':
    case 'grammar':
      return (item as ItemOf<'topics'> | ItemOf<'grammar'>).slug;
    default:
      throw new Error(`Неизвестный тип ${String(type)}`);
  }
}

export interface BundleInput {
  words?: ItemOf<'words'>[];
  topics?: ItemOf<'topics'>[];
  grammar?: ItemOf<'grammar'>[];
  placement?: ItemOf<'placement'>[];
}

export interface BundleRules {
  minTopicWords: number;
  maxTopicWords: number;
  /** Требования CNT-06 к пулу стартового теста. */
  placementMinimum: Record<'A1' | 'A2' | 'B1', number>;
}

export const DEFAULT_BUNDLE_RULES: BundleRules = {
  minTopicWords: 30,
  maxTopicWords: 400,
  placementMinimum: { A1: 12, A2: 9, B1: 9 },
};

/**
 * Межфайловые проверки: слова тем существуют и идут от простых к сложным, уровень темы —
 * уровень входа (самые простые слова темы; ADR-0011), размер тем, пул стартового теста.
 * `knownWordLevels` — уровни слов, уже находящихся в БД (для импорта тем отдельным файлом).
 */
export function validateBundle(
  bundle: BundleInput,
  knownWordLevels: Map<string, Level> = new Map(),
  rules: BundleRules = DEFAULT_BUNDLE_RULES,
): ContentError[] {
  const errors: ContentError[] = [];
  const levels = new Map(knownWordLevels);
  for (const w of bundle.words ?? []) levels.set(w.key, w.level);

  (bundle.topics ?? []).forEach((topic, i) => {
    const row = i + 1;
    const size = new Set(topic.words).size;
    if (size !== topic.words.length) {
      errors.push(err(row, 'words', 'Слова в теме повторяются'));
    }
    if (size < rules.minTopicWords || size > rules.maxTopicWords) {
      errors.push(
        err(row, 'words', `В теме должно быть ${rules.minTopicWords}–${rules.maxTopicWords} слов`),
      );
    }
    let minLevel: Level | null = null;
    let prevLevel: Level | null = null;
    topic.words.forEach((key, j) => {
      const level = levels.get(key);
      if (!level) {
        errors.push(err(row, `words[${j}]`, `Слово "${key}" не найдено`));
        return;
      }
      if (prevLevel && levelIndex(level) < levelIndex(prevLevel)) {
        errors.push(
          err(row, `words[${j}]`, `Слово "${key}" (${level}) стоит после слов уровня ${prevLevel}`),
        );
      }
      prevLevel = level;
      if (!minLevel || levelIndex(level) < levelIndex(minLevel)) minLevel = level;
    });
    if (minLevel && minLevel !== topic.level) {
      errors.push(
        err(
          row,
          'level',
          `Уровень темы должен совпадать с уровнем её самых простых слов (${minLevel})`,
        ),
      );
    }
  });

  if (bundle.placement) {
    const counts = { A1: 0, A2: 0, B1: 0 };
    for (const q of bundle.placement) counts[q.level]++;
    for (const lvl of ['A1', 'A2', 'B1'] as const) {
      if (counts[lvl] < rules.placementMinimum[lvl]) {
        errors.push(
          err(
            0,
            'level',
            `В пуле теста ${counts[lvl]} вопросов ${lvl}, нужно ≥ ${rules.placementMinimum[lvl]}`,
          ),
        );
      }
    }
  }
  return errors;
}

export function levelIndex(level: Level): number {
  return LEVELS.indexOf(level);
}

// ---------------------------------------------------------------------------------------------

function fail<T extends ContentType>(
  type: T,
  row: number,
  field: string,
  message: string,
): ParsedContent<T> {
  return { type, items: [], errors: [err(row, field, message)] };
}

function err(row: number, field: string, message: string): ContentError {
  return { row, field, code: 'VALIDATION_ERROR', message };
}

function jsonToRaw(type: ContentType, content: string): { row: number; value: unknown }[] {
  let data: unknown;
  try {
    data = JSON.parse(content.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('Файл не является корректным JSON');
  }
  let items: unknown;
  if (Array.isArray(data)) {
    items = data;
  } else if (data && typeof data === 'object' && 'items' in data) {
    const declared = (data as { type?: unknown }).type;
    if (declared !== undefined && declared !== type) {
      throw new Error(`Тип файла "${String(declared)}" не совпадает с выбранным "${type}"`);
    }
    items = (data as { items: unknown }).items;
  }
  if (!Array.isArray(items)) throw new Error('Ожидается массив items');
  return items.map((value, i) => ({ row: i + 1, value }));
}

function csvToRaw(type: ContentType, rows: CsvRow[]): { row: number; value: unknown }[] {
  return rows.map(({ line, values: v }) => ({
    row: line,
    value: type === 'words' ? csvWord(v) : csvTopic(v),
  }));
}

const list = (s: string | undefined): string[] =>
  (s ?? '')
    .split('|')
    .map((x) => x.trim())
    .filter(Boolean);
const orNull = (s: string | undefined): string | null => (s && s.length > 0 ? s : null);
const num = (s: string | undefined): number | string =>
  s !== undefined && /^-?\d+$/.test(s) ? Number(s) : (s ?? '');

function csvSource(v: Record<string, string>, prefix: string): Record<string, unknown> | undefined {
  const name = v[`${prefix}source_name`];
  const license = v[`${prefix}source_license`];
  const url = v[`${prefix}source_url`];
  if (!name && !license && !url) return undefined;
  return {
    name: name ?? '',
    license: license ?? '',
    author: orNull(v[`${prefix}source_author`]),
    url: url ?? '',
  };
}

function csvWord(v: Record<string, string>): Record<string, unknown> {
  const examples: Record<string, unknown>[] = [];
  for (const n of [1, 2]) {
    const en = v[`example${n}_en`];
    if (!en) continue;
    examples.push({
      text_en: en,
      text_ru: v[`example${n}_ru`] ?? '',
      source: csvSource(v, `example${n}_`),
    });
  }
  return {
    key: v.key ?? '',
    text_en: v.text_en ?? '',
    ipa: v.ipa ?? '',
    translations_ru: list(v.translations_ru),
    part_of_speech: v.part_of_speech ?? '',
    level: v.level ?? '',
    frequency_rank: num(v.frequency_rank),
    image_url: orNull(v.image_url),
    audio_url: orNull(v.audio_url),
    source: csvSource(v, ''),
    examples,
  };
}

function csvTopic(v: Record<string, string>): Record<string, unknown> {
  return {
    slug: v.slug ?? '',
    title_ru: v.title_ru ?? '',
    description_ru: v.description_ru ?? '',
    icon: v.icon ?? '',
    level: v.level ?? '',
    sort_order: num(v.sort_order),
    is_published: ['true', '1', 'yes'].includes((v.is_published ?? '').toLowerCase()),
    words: list(v.words),
  };
}

function toContentError(row: number, path: PropertyKey[], message: string): ContentError {
  const field = formatPath(path);
  const isAttribution = path.some((p) => p === 'source');
  return {
    row,
    field,
    code: isAttribution ? 'ATTRIBUTION_MISSING' : 'VALIDATION_ERROR',
    message: isAttribution ? `Не указана атрибуция (${field}): ${message}` : message,
  };
}

export function formatPath(path: PropertyKey[]): string {
  return path.reduce<string>((acc, p) => {
    if (typeof p === 'number') return `${acc}[${p}]`;
    return acc ? `${acc}.${String(p)}` : String(p);
  }, '');
}

function duplicateKeyErrors<T extends ContentType>(
  type: T,
  items: { row: number; item: ItemOf<T> }[],
): ContentError[] {
  const seen = new Map<string, number>();
  const errors: ContentError[] = [];
  for (const { row, item } of items) {
    const key = naturalKey(type, item);
    const prev = seen.get(key);
    if (prev !== undefined) {
      errors.push(
        err(
          row,
          type === 'topics' || type === 'grammar' ? 'slug' : 'key',
          `Дубликат "${key}" (запись ${prev})`,
        ),
      );
    } else {
      seen.set(key, row);
    }
  }
  return errors;
}

function grammarFileErrors(items: { row: number; item: ItemOf<'grammar'> }[]): ContentError[] {
  const errors: ContentError[] = [];
  const orders = new Map<string, number>();
  for (const { row, item } of items) {
    const k = `${item.section}:${item.sort_order}`;
    if (orders.has(k)) {
      errors.push(
        err(
          row,
          'sort_order',
          `Повторяющийся sort_order ${item.sort_order} в разделе ${item.section}`,
        ),
      );
    }
    orders.set(k, row);
    if (item.section_cheatsheet_md && item.sort_order !== 1) {
      errors.push(
        err(row, 'section_cheatsheet_md', 'Шпаргалка указывается только у первого урока раздела'),
      );
    }
  }
  return errors;
}
