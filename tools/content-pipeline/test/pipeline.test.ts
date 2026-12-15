import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { levelIndex, mapCefrjPos, parseCefrj, primaryHeadword } from '../src/cefrj';
import { addExamples, analyzeSentence } from '../src/examples';
import { exportWords } from '../src/export';
import { readLines } from '../src/io';
import { buildDictIndex, dictKey, normalizeIpa, pickIpa, pickTranslations } from '../src/kaikki';
import { expandToken, lemmaCandidates, tokenize } from '../src/lemmatize';
import { isUsable, loadTatoeba, TATOEBA_CC0, TATOEBA_CC_BY } from '../src/tatoeba';
import type { WordDraft } from '../src/types';
import { buildWords, parseFrequencyList } from '../src/words';

const fixtures = join(import.meta.dirname, 'fixtures');
const fixture = (name: string) => join(fixtures, name);

async function buildFixtureWords() {
  const { entries } = parseCefrj(readFileSync(fixture('cefrj.csv'), 'utf8'));
  const wanted = new Set(entries.map((e) => dictKey(e.headword, e.pos)));
  const { index, badLines } = await buildDictIndex(readLines(fixture('kaikki.jsonl')), wanted);
  return { entries, index, badLines, ...buildWords(entries, index) };
}

async function loadFixtureTatoeba() {
  const dir = (name: string) => readLines(join(fixtures, 'tatoeba', name));
  return loadTatoeba({
    sentences: dir('sentences_detailed.csv'),
    links: dir('links.csv'),
    cc0: dir('sentences_CC0.csv'),
    tags: dir('tags.csv'),
  });
}

describe('CEFR-J', () => {
  it('maps parts of speech and skips service entries', () => {
    expect(mapCefrjPos('modal auxiliary')).toBe('verb');
    expect(mapCefrjPos('Number')).toBe('numeral');
    expect(mapCefrjPos('infinitive-to')).toBeNull();
    expect(primaryHeadword('a.m./A.M./am/AM')).toBe('a.m.');
  });

  it('parses levels, dedupes word+pos keeping the lowest level and counts order per level', () => {
    const { entries, skipped } = parseCefrj(readFileSync(fixture('cefrj.csv'), 'utf8'));
    const be = entries.filter((e) => e.headword === 'be');
    expect(be).toEqual([{ headword: 'be', pos: 'verb', level: 'A1', order: 2 }]);
    // `be` (A2 дубль) и `to` (infinitive-to) пропущены; C1/C2 теперь допустимые уровни.
    expect(skipped).toBe(2);
    expect(entries.find((e) => e.headword === 'is')).toMatchObject({ level: 'C1' });
    expect(entries.find((e) => e.headword === 'travel')).toMatchObject({ level: 'A2', order: 1 });
  });

  it('builds a lemma → level index including parts of multi-word units', () => {
    const { entries } = parseCefrj(readFileSync(fixture('cefrj.csv'), 'utf8'));
    const levels = levelIndex(entries);
    expect(levels.get('i')).toBe('A1');
    expect(levels.get('according')).toBe('B1');
    expect(levels.get('to')).toBe('A1');
  });
});

describe('kaikki', () => {
  it('prefers British IPA, then untagged, never US-only', () => {
    expect(
      pickIpa([
        { ipa: '/a/', tags: ['US'] },
        { ipa: '/b/', tags: ['UK'] },
      ]),
    ).toBe('/b/');
    expect(pickIpa([{ ipa: '/a/', tags: ['US'] }, { ipa: '/c/' }])).toBe('/c/');
    expect(pickIpa([{ ipa: '/a/', tags: ['General-American'] }])).toBeNull();
    expect(pickIpa(undefined)).toBeNull();
    expect(normalizeIpa('[bʊk]')).toBe('/bʊk/');
  });

  it('takes up to three unique Russian translations, senses first', () => {
    expect(
      pickTranslations({
        translations: [{ code: 'ru', word: 'г' }],
        senses: [
          {
            translations: [
              { code: 'ru', word: 'а' },
              { code: 'en', word: 'x' },
            ],
          },
          {
            translations: [
              { lang_code: 'ru', word: 'а' },
              { code: 'ru', word: 'б ' },
            ],
          },
          { translations: [{ code: 'ru', word: 'в' }] },
        ],
      }),
    ).toEqual(['а', 'б', 'в']);
  });

  it('indexes only wanted entries and fills gaps from homonyms', async () => {
    const { index, badLines } = await buildFixtureWords();
    expect(badLines).toBe(1);
    expect(index.get('travel#verb')).toMatchObject({
      ipa: '/ˈtræv.əl/',
      translations: ['путешествовать'],
    });
    // Статья другого языка не перетирает английскую.
    expect(index.get('apple#noun')?.translations).toEqual(['яблоко']);
    expect(index.has('book#verb')).toBe(false);
  });
});

describe('buildWords (CNT-02)', () => {
  it('produces attributed drafts with flags and a report', async () => {
    const { items, report } = await buildFixtureWords();
    const apple = items.find((w) => w.key === 'apple#noun');
    expect(apple).toMatchObject({
      ipa: '/ˈæp.əl/',
      translations_ru: ['яблоко'],
      level: 'A1',
      flags: ['needs_example'],
      source: { license: 'CC BY-SA 4.0', url: 'https://en.wiktionary.org/wiki/apple' },
    });
    expect(items.find((w) => w.key === 'read#verb')?.flags).toEqual([
      'needs_review',
      'no_ipa',
      'needs_example',
    ]);
    expect(items.find((w) => w.key === 'according to#preposition')?.source.url).toBe(
      'https://en.wiktionary.org/wiki/according_to',
    );
    expect(report).toMatchObject({ total: items.length, matched: 6, no_ipa: items.length - 5 });
    expect(report.needs_review).toBe(items.length - 5);
  });

  it('is deterministic and sorted by level, rank, key', async () => {
    const first = (await buildFixtureWords()).items;
    const second = (await buildFixtureWords()).items;
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
    const levels = first.map((w) => w.level);
    expect(levels).toEqual([...levels].sort());
  });

  it('uses an open frequency list when given', async () => {
    const { entries, index } = await buildFixtureWords();
    const frequency = parseFrequencyList('# comment\nthe\napple 7\nthe 99\n\neat\n');
    expect(frequency).toEqual(
      new Map([
        ['the', 1],
        ['apple', 7],
        ['eat', 4],
      ]),
    );
    const { items } = buildWords(entries, index, { frequency, cefrjVersion: '1.5' });
    expect(items.find((w) => w.key === 'apple#noun')?.frequency_rank).toBe(7);
  });
});

describe('lemmatizer', () => {
  it('tokenizes words, contractions and numbers', () => {
    expect(tokenize('I don’t have 2.5 well-known cats!')).toEqual([
      'I',
      "don't",
      'have',
      '2.5',
      'well-known',
      'cats',
    ]);
  });

  it('expands contractions and hyphenated words', () => {
    expect(expandToken("don't")).toEqual(['do', 'not']);
    expect(expandToken("can't")).toEqual(['can', 'not']);
    expect(expandToken("I'm")).toEqual(['i', 'be']);
    expect(expandToken("Tom's")).toEqual(['tom']);
    expect(expandToken('well-known')).toEqual(['well', 'known']);
  });

  it('proposes candidate lemmas for regular and irregular forms', () => {
    expect(lemmaCandidates('Went')).toContain('go');
    expect(lemmaCandidates('studies')).toContain('study');
    expect(lemmaCandidates('stopped')).toContain('stop');
    expect(lemmaCandidates('making')).toContain('make');
    expect(lemmaCandidates('bigger')).toContain('big');
    expect(lemmaCandidates('boxes')).toContain('box');
    expect(lemmaCandidates('knives')).toContain('knife');
    expect(lemmaCandidates('quickly')).toContain('quick');
  });

  it('rejects sentences with words outside the list but allows names and numbers', () => {
    const levels = new Map([
      ['i', 'A1'],
      ['like', 'A1'],
      ['apple', 'A1'],
      ['abroad', 'B1'],
    ] as const);
    expect(analyzeSentence('I like apples.', levels)).toEqual({
      lemmas: new Set(['i', 'like', 'apple']),
      maxLevel: 0,
    });
    expect(analyzeSentence('I like Tom and apples.', levels)).toBeNull();
    expect(analyzeSentence('I like Tom, 3 apples.', levels)?.maxLevel).toBe(0);
    expect(analyzeSentence('Abroad I like apples.', levels)?.maxLevel).toBe(2);
    expect(analyzeSentence('Tom likes apples.', levels)).toBeNull();
  });
});

describe('Tatoeba (CNT-03)', () => {
  it('loads EN–RU pairs, applies tags and licence rules', async () => {
    const { pairs, licenseFilteredOut } = await loadFixtureTatoeba();
    const ids = pairs.map((p) => p.en.id);
    expect(ids).not.toContain(17); // @change
    expect(ids).not.toContain(11); // длиннее 12 слов
    expect(ids).toContain(5); // CC0 без автора допустим
    expect(pairs.find((p) => p.en.id === 3)?.en.verified).toBe(true);
    expect(licenseFilteredOut).toBe(0);
  });

  it('requires an author for CC BY and rejects unknown licences', () => {
    const base = { id: 1, text: 'x', verified: false };
    expect(isUsable({ ...base, author: null, license: TATOEBA_CC_BY })).toBe(false);
    expect(isUsable({ ...base, author: null, license: TATOEBA_CC0 })).toBe(true);
    expect(isUsable({ ...base, author: 'a', license: 'CC BY-NC' })).toBe(false);
  });

  it('counts pairs dropped for attribution', async () => {
    const lines = (rows: string[]) => rows;
    const corpus = await loadTatoeba({
      sentences: lines(['1\teng\tI like apples.\t\\N', '2\trus\tЯ люблю яблоки.\tb']),
      links: lines(['1\t2', 'x\ty']),
    });
    expect(corpus).toEqual({ pairs: [], licenseFilteredOut: 1 });
  });

  it('adds up to two short, level-appropriate, deduplicated examples', async () => {
    const { entries, items } = await buildFixtureWords();
    const { pairs, licenseFilteredOut } = await loadFixtureTatoeba();
    const { items: withExamples, report } = addExamples(
      items,
      pairs,
      levelIndex(entries),
      licenseFilteredOut,
    );
    const byKey = (key: string) => withExamples.find((w) => w.key === key) as WordDraft;

    expect(byKey('apple#noun').examples.map((e) => e.text_en)).toEqual([
      'I like apples.',
      'I ate the apple.',
    ]);
    expect(byKey('apple#noun').examples[0]?.source).toEqual({
      name: 'Tatoeba',
      license: 'CC BY 2.0 FR',
      author: 'alice (en), boris (ru)',
      url: 'https://tatoeba.org/sentences/show/1',
    });
    expect(byKey('apple#noun').examples[1]?.source).toMatchObject({
      license: 'CC0 1.0 / CC BY 2.0 FR',
      author: 'boris',
    });
    expect(byKey('apple#noun').flags).toEqual([]);
    // abroad (B1) выше уровня travel (A2): пример не подходит.
    expect(byKey('travel#verb').flags).toContain('needs_example');
    expect(byKey('abroad#adverb').examples).toHaveLength(1);
    expect(byKey('according to#preposition').examples[0]?.text_ru).toBe(
      'По словам Тома, завтра будет дождь.',
    );
    expect(report.words_total).toBe(items.length);
    expect(report.with_1_example + report.with_2_examples + report.needs_example).toBe(
      items.length,
    );
    for (const word of withExamples) {
      for (const example of word.examples) {
        expect(example.text_en.split(/\s+/).length).toBeLessThanOrEqual(12);
      }
    }
  });

  it('keeps existing examples and does not exceed two', async () => {
    const { entries, items } = await buildFixtureWords();
    const { pairs } = await loadFixtureTatoeba();
    const apple = items.find((w) => w.key === 'apple#noun') as WordDraft;
    const curated = {
      ...apple,
      examples: [
        {
          text_en: 'I like apples!',
          text_ru: 'Люблю яблоки!',
          source: { name: 'In-house', license: 'Proprietary', url: 'urn:x' },
        },
      ],
    };
    const { items: out } = addExamples([curated], pairs, levelIndex(entries));
    expect(out[0]?.examples.map((e) => e.text_en)).toEqual(['I like apples!', 'I ate the apple.']);
  });
});

describe('export', () => {
  it('exports only complete, schema-valid words and keeps curated entries', async () => {
    const { entries, items } = await buildFixtureWords();
    const { pairs } = await loadFixtureTatoeba();
    const { items: drafts } = addExamples(items, pairs, levelIndex(entries));
    const curatedEat = {
      ...(drafts.find((w) => w.key === 'eat#verb') as WordDraft),
      translations_ru: ['есть'],
      flags: undefined,
    };
    delete curatedEat.flags;
    const broken = { ...(drafts.find((w) => w.key === 'apple#noun') as WordDraft), key: 'wrong' };

    const { file, report } = exportWords([...drafts, broken], [curatedEat]);
    expect(file.type).toBe('words');
    expect(file.items[0]).toEqual(curatedEat);
    expect(file.items.map((w) => w.key)).toContain('apple#noun');
    expect(file.items.map((w) => w.key)).not.toContain('travel#verb');
    expect(report.kept_from_base).toBe(1);
    expect(report.invalid).toEqual([{ key: 'wrong', issues: [expect.stringContaining('key')] }]);
    expect(report.exported).toBe(file.items.length);
    expect(report.skipped_flagged).toBeGreaterThan(0);
  });
});
