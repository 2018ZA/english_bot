import { describe, expect, it } from 'vitest';
import {
  countWords,
  exerciseInvariantIssues,
  extractAnchors,
  formatPath,
  levelIndex,
  naturalKey,
  parseContentFile,
  parseCsv,
  toCsv,
  validateBundle,
  type ItemOf,
} from '../src/index';

const src = {
  name: 'Tatoeba',
  license: 'CC BY 2.0 FR',
  author: 'CK',
  url: 'https://tatoeba.org/s/1',
};

function word(overrides: Partial<ItemOf<'words'>> = {}): Record<string, unknown> {
  return {
    key: 'apple#noun',
    text_en: 'apple',
    ipa: '/ˈæp.əl/',
    translations_ru: ['яблоко'],
    part_of_speech: 'noun',
    level: 'A1',
    frequency_rank: 812,
    image_url: null,
    source: src,
    examples: [
      { text_en: 'I eat an apple every day.', text_ru: 'Я ем яблоко каждый день.', source: src },
    ],
    ...overrides,
  };
}

function lesson(
  exerciseCount = 10,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    section: 'tenses',
    slug: 'present-simple',
    title: 'Present Simple',
    level: 'A1',
    sort_order: 1,
    is_comparison: false,
    section_cheatsheet_md: '| a | b |\n|---|---|',
    theory_md: '## Формула {#formula}\nI work.',
    exercises: Array.from({ length: exerciseCount }, (_, i) => ({
      key: `ps-${i}`,
      type: 'choose_form',
      prompt: 'She ___ to work.',
      options: ['go', 'goes', 'went'],
      answers: ['goes'],
      explanation: '-s с he/she/it',
      rule_anchor: 'formula',
    })),
    ...overrides,
  };
}

const json = (type: string, items: unknown[]): string => JSON.stringify({ type, items });

describe('words', () => {
  it('принимает корректное слово', () => {
    const r = parseContentFile('words', 'w.json', json('words', [word()]));
    expect(r.errors).toEqual([]);
    expect(r.items[0]?.item.key).toBe('apple#noun');
  });

  it('без ipa — ошибка валидации с номером записи', () => {
    const { ipa: _ipa, ...noIpa } = word() as Record<string, unknown>;
    const r = parseContentFile('words', 'w.json', json('words', [word(), noIpa]));
    expect(r.errors).toContainEqual(
      expect.objectContaining({ row: 2, field: 'ipa', code: 'VALIDATION_ERROR' }),
    );
  });

  it('без source — ATTRIBUTION_MISSING', () => {
    const r = parseContentFile(
      'words',
      'w.json',
      json('words', [word({ source: undefined as never })]),
    );
    expect(r.errors[0]).toMatchObject({ row: 1, field: 'source', code: 'ATTRIBUTION_MISSING' });
  });

  it('без источника примера — ATTRIBUTION_MISSING с путём', () => {
    const w = word({ examples: [{ text_en: 'An apple.', text_ru: 'Яблоко.' } as never] });
    const r = parseContentFile('words', 'w.json', json('words', [w]));
    expect(r.errors[0]).toMatchObject({ field: 'examples[0].source', code: 'ATTRIBUTION_MISSING' });
  });

  it('неверный уровень', () => {
    const r = parseContentFile('words', 'w.json', json('words', [word({ level: 'D1' as never })]));
    expect(r.errors[0]).toMatchObject({
      field: 'level',
      message: 'Допустимо A1, A2, B1, B2, C1, C2',
    });
    const c2 = parseContentFile('words', 'w.json', json('words', [word({ level: 'C2' })]));
    expect(c2.errors).toEqual([]);
  });

  it('ключ должен совпадать с text_en#pos', () => {
    const r = parseContentFile('words', 'w.json', json('words', [word({ key: 'apple#verb' })]));
    expect(r.errors[0]).toMatchObject({ field: 'key' });
  });

  it('пример длиннее 12 слов отклоняется', () => {
    const long = 'one two three four five six seven eight nine ten eleven twelve thirteen';
    const r = parseContentFile(
      'words',
      'w.json',
      json('words', [word({ examples: [{ text_en: long, text_ru: 'x', source: src }] })]),
    );
    expect(r.errors[0]?.field).toBe('examples[0].text_en');
  });

  it('дубликаты ключей в файле', () => {
    const r = parseContentFile('words', 'w.json', json('words', [word(), word()]));
    expect(r.errors).toContainEqual(expect.objectContaining({ row: 2, field: 'key' }));
  });

  it('лишнее поле отклоняется', () => {
    const r = parseContentFile('words', 'w.json', json('words', [{ ...word(), extra: 1 }]));
    expect(r.errors.length).toBe(1);
  });

  it('CSV со словами и примерами', () => {
    const csv = [
      'key;text_en;ipa;translations_ru;part_of_speech;level;frequency_rank;source_name;source_license;source_author;source_url;example1_en;example1_ru;example1_source_name;example1_source_license;example1_source_author;example1_source_url',
      'apple#noun;apple;/ˈæp.əl/;яблоко|яблоня;noun;A1;812;Wiktionary;CC BY-SA 4.0;;https://w/apple;"I eat an apple; daily.";Я ем яблоко.;Tatoeba;CC BY 2.0 FR;CK;https://t/1',
    ].join('\n');
    const r = parseContentFile('words', 'w.csv', csv);
    expect(r.errors).toEqual([]);
    expect(r.items[0]).toMatchObject({ row: 2, item: { translations_ru: ['яблоко', 'яблоня'] } });
    expect(r.items[0]?.item.examples[0]?.text_en).toBe('I eat an apple; daily.');
  });

  it('CSV без источника примера даёт ATTRIBUTION_MISSING с номером строки файла', () => {
    const csv = [
      'key,text_en,ipa,translations_ru,part_of_speech,level,frequency_rank,source_name,source_license,source_url,example1_en,example1_ru',
      'apple#noun,apple,/a/,яблоко,noun,A1,1,W,CC,https://w,An apple.,Яблоко.',
    ].join('\n');
    const r = parseContentFile('words', 'w.csv', csv);
    expect(r.errors[0]).toMatchObject({ row: 2, code: 'ATTRIBUTION_MISSING' });
  });
});

describe('файлы и типы', () => {
  it('некорректный JSON', () => {
    const r = parseContentFile('words', 'w.json', '{oops');
    expect(r.errors[0]?.message).toMatch(/JSON/);
  });

  it('несовпадение типа файла', () => {
    const r = parseContentFile('topics', 't.json', json('words', []));
    expect(r.errors[0]?.message).toMatch(/не совпадает/);
  });

  it('массив без обёртки допустим', () => {
    const r = parseContentFile('words', 'w.json', JSON.stringify([word()]));
    expect(r.items).toHaveLength(1);
  });

  it('объект без items отклоняется', () => {
    expect(parseContentFile('words', 'w.json', '{}').errors).toHaveLength(1);
  });

  it('CSV для грамматики запрещён', () => {
    const r = parseContentFile('grammar', 'g.csv', 'a,b\n1,2');
    expect(r.errors[0]?.message).toMatch(/CSV/);
  });

  it('naturalKey', () => {
    expect(naturalKey('topics', { slug: 'food' } as ItemOf<'topics'>)).toBe('food');
    expect(naturalKey('placement', { key: 'pt-1' } as ItemOf<'placement'>)).toBe('pt-1');
  });
});

describe('topics', () => {
  const topic = {
    slug: 'food',
    title_ru: 'Еда',
    description_ru: 'Продукты',
    icon: '🍎',
    level: 'A1',
    sort_order: 1,
    is_published: true,
    words: ['apple#noun'],
  };

  it('JSON и CSV', () => {
    expect(parseContentFile('topics', 't.json', json('topics', [topic])).errors).toEqual([]);
    const csv =
      'slug,title_ru,description_ru,icon,level,sort_order,is_published,words\nfood,Еда,Продукты,🍎,A1,1,true,apple#noun|bread#noun\n';
    const r = parseContentFile('topics', 't.csv', csv);
    expect(r.errors).toEqual([]);
    expect(r.items[0]?.item.words).toEqual(['apple#noun', 'bread#noun']);
  });

  it('неверный slug', () => {
    const r = parseContentFile('topics', 't.json', json('topics', [{ ...topic, slug: 'Food!' }]));
    expect(r.errors[0]?.field).toBe('slug');
  });
});

describe('grammar', () => {
  it('урок с 10 упражнениями проходит, с 9 — нет', () => {
    expect(parseContentFile('grammar', 'g.json', json('grammar', [lesson(10)])).errors).toEqual([]);
    const r = parseContentFile('grammar', 'g.json', json('grammar', [lesson(9)]));
    expect(r.errors[0]?.message).toMatch(/не менее 10/);
  });

  it('несуществующий якорь', () => {
    const l = lesson(10, { theory_md: '## Формула {#form}\n' });
    const r = parseContentFile('grammar', 'g.json', json('grammar', [l]));
    expect(r.errors.some((e) => e.field.endsWith('rule_anchor'))).toBe(true);
  });

  it('HTML в теории запрещён', () => {
    const l = lesson(10, { theory_md: '## Формула {#formula}\n<script>alert(1)</script>' });
    const r = parseContentFile('grammar', 'g.json', json('grammar', [l]));
    expect(r.errors.some((e) => e.field === 'theory_md')).toBe(true);
  });

  it('шпаргалка только у первого урока и уникальный sort_order', () => {
    const a = lesson(10);
    const b = lesson(10, { slug: 'b', sort_order: 1 });
    const c = lesson(10, { slug: 'c', sort_order: 2 });
    const r = parseContentFile('grammar', 'g.json', json('grammar', [a, b, c]));
    expect(r.errors.map((e) => e.field)).toEqual(['sort_order', 'section_cheatsheet_md']);
  });

  it('повторяющийся ключ упражнения', () => {
    const l = lesson(10);
    (l.exercises as { key: string }[])[1]!.key = 'ps-0';
    const r = parseContentFile('grammar', 'g.json', json('grammar', [l]));
    expect(r.errors[0]?.field).toBe('exercises[1].key');
  });
});

describe('инварианты упражнений', () => {
  it('word_order', () => {
    expect(
      exerciseInvariantIssues({ type: 'word_order', options: ['work', 'I'], answers: ['I work'] }),
    ).toEqual([]);
    expect(
      exerciseInvariantIssues({ type: 'word_order', options: ['work', 'I'], answers: ['I works'] }),
    ).toHaveLength(1);
  });

  it('find_error', () => {
    expect(
      exerciseInvariantIssues({
        type: 'find_error',
        options: ['She', 'go', 'home'],
        answers: ['go'],
      }),
    ).toEqual([]);
    expect(
      exerciseInvariantIssues({ type: 'find_error', options: ['go', 'go'], answers: ['go'] }),
    ).toHaveLength(1);
  });

  it('choose_form: ответ из вариантов, 3–4 варианта, без повторов', () => {
    expect(
      exerciseInvariantIssues({ type: 'choose_form', options: ['a', 'b'], answers: ['a'] }),
    ).toHaveLength(1);
    expect(
      exerciseInvariantIssues({
        type: 'translate_choice',
        options: ['a', 'b', 'c'],
        answers: ['d'],
      }),
    ).toHaveLength(1);
    expect(
      exerciseInvariantIssues({ type: 'choose_form', options: ['a', 'a', 'c'], answers: ['a'] }),
    ).toHaveLength(1);
  });
});

describe('placement', () => {
  const q = {
    key: 'pt-a1-001',
    level: 'A1',
    type: 'choose_form',
    prompt: 'I ___ a student.',
    options: ['am', 'is', 'are'],
    answers: ['am'],
    explanation: 'I am',
  };
  it('ответ среди вариантов', () => {
    expect(parseContentFile('placement', 'p.json', json('placement', [q])).errors).toEqual([]);
    const r = parseContentFile(
      'placement',
      'p.json',
      json('placement', [{ ...q, answers: ['be'] }]),
    );
    expect(r.errors[0]?.field).toBe('answers');
  });
});

describe('validateBundle', () => {
  const t = (words: string[], level = 'A1') =>
    ({
      slug: 's',
      title_ru: 't',
      description_ru: 'd',
      icon: 'i',
      level,
      sort_order: 1,
      is_published: true,
      words,
    }) as ItemOf<'topics'>;

  const loose = {
    minTopicWords: 1,
    maxTopicWords: 5,
    placementMinimum: { A1: 0, A2: 0, B1: 0 },
  };

  it('уровень темы — уровень самых простых слов; отсутствующее слово', () => {
    const words = [word({ key: 'b#noun', text_en: 'b', level: 'B1' })] as ItemOf<'words'>[];
    const errors = validateBundle({ words, topics: [t(['b#noun', 'x#noun'])] }, new Map(), loose);
    expect(errors.map((e) => e.message)).toEqual([
      'Слово "x#noun" не найдено',
      'Уровень темы должен совпадать с уровнем её самых простых слов (B1)',
    ]);
    expect(validateBundle({ words, topics: [t(['b#noun'], 'B1')] }, new Map(), loose)).toEqual([]);
  });

  it('слова темы идут от простых к сложным', () => {
    const known = new Map([
      ['a#noun', 'A1' as const],
      ['c#noun', 'C2' as const],
      ['b#noun', 'B2' as const],
    ]);
    expect(validateBundle({ topics: [t(['a#noun', 'b#noun', 'c#noun'])] }, known, loose)).toEqual(
      [],
    );
    expect(
      validateBundle({ topics: [t(['a#noun', 'c#noun', 'b#noun'])] }, known, loose).map(
        (e) => e.message,
      ),
    ).toEqual(['Слово "b#noun" (B2) стоит после слов уровня C2']);
  });

  it('размер темы и уровни из БД', () => {
    const known = new Map([['a#noun', 'A1' as const]]);
    expect(validateBundle({ topics: [t(['a#noun'])] }, known)).toHaveLength(1);
    expect(validateBundle({ topics: [t(['a#noun', 'a#noun'])] }, known)[0]?.message).toMatch(
      /повторяются/,
    );
  });

  it('распределение пула стартового теста', () => {
    const errors = validateBundle({ placement: [] });
    expect(errors).toHaveLength(3);
  });
});

describe('утилиты', () => {
  it('csv: кавычки, переносы строк, BOM, пустые строки', () => {
    const rows = parseCsv('﻿a,b\r\n"x ""y""","line1\nline2"\r\n\r\n3,4');
    expect(rows).toEqual([
      { line: 2, values: { a: 'x "y"', b: 'line1\nline2' } },
      { line: 5, values: { a: '3', b: '4' } },
    ]);
    expect(parseCsv('')).toEqual([]);
    expect(() => parseCsv('a\n"oops')).toThrow(/Незакрытая/);
  });

  it('toCsv экранирует значения', () => {
    expect(toCsv(['a', 'b'], [{ a: 'x;y', b: null }])).toBe('a;b\r\n"x;y";\r\n');
  });

  it('countWords, extractAnchors, formatPath, levelIndex', () => {
    expect(countWords('  I  eat  ')).toBe(2);
    expect([...extractAnchors('## A {#a}\n## B {#b-2}')]).toEqual(['a', 'b-2']);
    expect(formatPath(['examples', 0, 'source', 'url'])).toBe('examples[0].source.url');
    expect(levelIndex('B2')).toBe(3);
  });
});
