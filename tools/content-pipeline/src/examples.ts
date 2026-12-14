import { LEVELS, type Level } from '@english-bot/content-schema';
import { expandToken, lemmaCandidates, tokenize } from './lemmatize';
import { sentenceUrl, type TatoebaPair } from './tatoeba';
import type { DraftExample, DraftFlag, WordDraft } from './types';

export const MAX_EXAMPLES = 2;

export interface ExamplesReport {
  words_total: number;
  with_1_example: number;
  with_2_examples: number;
  needs_example: number;
  license_filtered_out: number;
}

interface AnalyzedPair {
  pair: TatoebaPair;
  /** Леммы предложения, найденные в словаре. */
  lemmas: Set<string>;
  /** Самый высокий уровень среди лемм (индекс в LEVELS). */
  maxLevel: number;
  wordCount: number;
  normalized: string;
}

/**
 * Определяет леммы предложения и самый высокий уровень. null — в предложении есть слово
 * вне словаря (кроме имён собственных и чисел), такое предложение не подходит.
 */
export function analyzeSentence(
  text: string,
  levels: Map<string, Level>,
): { lemmas: Set<string>; maxLevel: number } | null {
  const lemmas = new Set<string>();
  let maxLevel = 0;
  const tokens = tokenize(text);
  for (const [i, token] of tokens.entries()) {
    if (/^\d/.test(token)) continue;
    for (const part of expandToken(token)) {
      let best: number | null = null;
      for (const candidate of lemmaCandidates(part)) {
        const level = levels.get(candidate);
        if (level === undefined) continue;
        lemmas.add(candidate);
        const idx = LEVELS.indexOf(level);
        best = best === null ? idx : Math.min(best, idx);
      }
      if (best === null) {
        // Имя собственное: с заглавной буквы не в начале предложения.
        const properNoun = i > 0 && /^[A-Z]/.test(token);
        if (!properNoun) return null;
        continue;
      }
      maxLevel = Math.max(maxLevel, best);
    }
  }
  return { lemmas, maxLevel };
}

function containsWord(analyzed: AnalyzedPair, word: WordDraft): boolean {
  const target = word.text_en.toLowerCase();
  if (target.includes(' ')) {
    // Многословные единицы («according to») ищем как фразу на границах слов.
    const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`\\b${escaped}\\b`, 'i').test(analyzed.pair.en.text);
  }
  return analyzed.lemmas.has(target);
}

function authorLabel(pair: TatoebaPair): string | null {
  const { en, ru } = pair;
  if (!en.author && !ru.author) return null;
  if (en.author === ru.author || !ru.author) return en.author;
  if (!en.author) return ru.author;
  return `${en.author} (en), ${ru.author} (ru)`;
}

function toExample(pair: TatoebaPair): DraftExample {
  const licenses = [...new Set([pair.en.license, pair.ru.license])].join(' / ');
  return {
    text_en: pair.en.text,
    text_ru: pair.ru.text,
    source: {
      name: 'Tatoeba',
      license: licenses,
      author: authorLabel(pair),
      url: sentenceUrl(pair.en.id),
    },
  };
}

/** Приоритет (CNT-03): короче → проще по уровню → проверено сообществом → меньший id. */
function compareCandidates(a: AnalyzedPair, b: AnalyzedPair): number {
  const verified = (p: AnalyzedPair) => (p.pair.en.verified ? 0 : 1) + (p.pair.ru.verified ? 0 : 1);
  return (
    a.wordCount - b.wordCount ||
    a.maxLevel - b.maxLevel ||
    verified(a) - verified(b) ||
    a.pair.en.id - b.pair.en.id ||
    a.pair.ru.id - b.pair.ru.id
  );
}

/**
 * CNT-03: дописывает каждому слову до двух примеров. Существующие примеры (например,
 * вычитанные методистом) сохраняются; без подходящих кандидатов слово получает `needs_example`.
 */
export function addExamples(
  words: WordDraft[],
  pairs: TatoebaPair[],
  levels: Map<string, Level>,
  licenseFilteredOut = 0,
): { items: WordDraft[]; report: ExamplesReport } {
  const analyzed: AnalyzedPair[] = [];
  const byLemma = new Map<string, AnalyzedPair[]>();
  for (const pair of pairs) {
    const result = analyzeSentence(pair.en.text, levels);
    if (!result) continue;
    const entry: AnalyzedPair = {
      pair,
      ...result,
      wordCount: tokenize(pair.en.text).length,
      normalized: pair.en.text
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim(),
    };
    analyzed.push(entry);
    for (const lemma of result.lemmas) {
      const list = byLemma.get(lemma) ?? [];
      list.push(entry);
      byLemma.set(lemma, list);
    }
  }

  const report: ExamplesReport = {
    words_total: words.length,
    with_1_example: 0,
    with_2_examples: 0,
    needs_example: 0,
    license_filtered_out: licenseFilteredOut,
  };

  const items = words.map((word) => {
    const examples = [...word.examples];
    const wordLevel = LEVELS.indexOf(word.level);
    const lemma = word.text_en.toLowerCase();
    const pool = lemma.includes(' ') ? analyzed : (byLemma.get(lemma) ?? []);
    const seen = new Set(
      examples.map((e) =>
        e.text_en
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, ' ')
          .trim(),
      ),
    );

    const candidates = pool
      .filter((c) => c.maxLevel <= wordLevel && containsWord(c, word))
      .sort(compareCandidates);
    for (const candidate of candidates) {
      if (examples.length >= MAX_EXAMPLES) break;
      if (seen.has(candidate.normalized)) continue;
      seen.add(candidate.normalized);
      examples.push(toExample(candidate.pair));
    }

    const flags: DraftFlag[] = word.flags.filter((f) => f !== 'needs_example');
    if (examples.length === 0) {
      flags.push('needs_example');
      report.needs_example++;
    } else if (examples.length === 1) {
      report.with_1_example++;
    } else {
      report.with_2_examples++;
    }
    return { ...word, examples, flags };
  });

  return { items, report };
}
