import { describe, expect, it } from 'vitest';
import { RECOGNITION_TYPES, PRODUCTION_TYPES, type Level } from '@english-bot/api-contract';
import {
  createScheduler,
  rateAnswers,
  scheduleWord,
  type WordSrsState,
} from '../../src/domain/fsrs';
import {
  buildGrammarItems,
  buildRetryItem,
  buildReviewLesson,
  buildWordsLesson,
  findWordForm,
  pickDistractors,
  pickLessonExercises,
  pickMixedExercises,
  type DistractorWord,
  type LessonWord,
} from '../../src/domain/lesson-builder';
import { seededRng } from '../../src/domain/rng';

const fsrsSettings = { fast_ms: 2500, slow_ms: 10000 };

describe('rateAnswers (BE-09)', () => {
  it.each([
    [[{ isCorrect: false, timeMs: 1000 }], 'again'],
    [
      [
        { isCorrect: true, timeMs: 1000 },
        { isCorrect: false, timeMs: 1000 },
      ],
      'again',
    ],
    [[{ isCorrect: true, timeMs: 12000 }], 'hard'],
    [[{ isCorrect: true, timeMs: 2000 }], 'easy'],
    [[{ isCorrect: true, timeMs: 5000 }], 'good'],
    [[], 'again'],
  ] as const)('%o → %s', (answers, rating) => {
    expect(rateAnswers(answers, fsrsSettings)).toBe(rating);
  });
  it('опечатка → не выше Hard; новые слова → не выше Good', () => {
    expect(rateAnswers([{ isCorrect: true, timeMs: 1000, withTypo: true }], fsrsSettings)).toBe(
      'hard',
    );
    expect(rateAnswers([{ isCorrect: true, timeMs: 1000 }], fsrsSettings, { maxGood: true })).toBe(
      'good',
    );
    expect(rateAnswers([{ isCorrect: false, timeMs: 1000 }], fsrsSettings, { maxGood: true })).toBe(
      'again',
    );
  });
});

describe('scheduleWord (BE-09)', () => {
  const scheduler = createScheduler(0.9);
  const day = (d: number) => new Date(Date.UTC(2026, 11, d, 9));
  const date = (d: number) => `2026-12-${String(d).padStart(2, '0')}`;

  it('три верных в один день → correct_streak = 1, статус learning', () => {
    let s: WordSrsState | null = null;
    for (let i = 0; i < 3; i++) s = scheduleWord(scheduler, s, 'good', day(1), date(1)).state;
    expect(s).toMatchObject({ correctStreak: 1, status: 'learning' });
  });

  it('три верных в разные дни → learned; ошибка → learning и обнуление', () => {
    let r = scheduleWord(scheduler, null, 'good', day(1), date(1));
    r = scheduleWord(scheduler, r.state, 'good', day(3), date(3));
    expect(r.becameLearned).toBe(false);
    r = scheduleWord(scheduler, r.state, 'good', day(9), date(9));
    expect(r.state.status).toBe('learned');
    expect(r.becameLearned).toBe(true);
    const again = scheduleWord(scheduler, r.state, 'again', day(30), date(30));
    expect(again.state).toMatchObject({ status: 'learning', correctStreak: 0 });
    expect(again.state.lapses).toBeGreaterThan(0);
    expect(again.log).toMatchObject({ rating: 'again', elapsedDays: 21 });
  });

  it('при Good интервал растёт, при Again повтор не позже чем через сутки', () => {
    let r = scheduleWord(scheduler, null, 'good', day(1), date(1));
    const intervals: number[] = [];
    let at = day(1);
    for (let i = 0; i < 4; i++) {
      intervals.push(r.state.scheduledDays);
      at = r.state.dueAt;
      r = scheduleWord(scheduler, r.state, 'good', at, at.toISOString().slice(0, 10));
    }
    for (let i = 1; i < intervals.length; i++)
      expect(intervals[i]).toBeGreaterThan(intervals[i - 1] as number);
    const failed = scheduleWord(scheduler, r.state, 'again', at, '2027-06-01');
    expect(failed.state.dueAt.getTime() - at.getTime()).toBeLessThanOrEqual(86_400_000);
  });

  it('целевое удержание влияет на интервал', () => {
    const r1 = scheduleWord(createScheduler(0.8), null, 'easy', day(1), date(1));
    const r2 = scheduleWord(createScheduler(0.97), null, 'easy', day(1), date(1));
    const next1 = scheduleWord(
      createScheduler(0.8),
      r1.state,
      'good',
      r1.state.dueAt,
      '2027-01-01',
    );
    const next2 = scheduleWord(
      createScheduler(0.97),
      r2.state,
      'good',
      r2.state.dueAt,
      '2027-01-01',
    );
    expect(next1.state.scheduledDays).toBeGreaterThan(next2.state.scheduledDays);
  });
});

const levels: Level[] = ['A1', 'A2', 'B1'];
function makeWord(i: number, overrides: Partial<LessonWord> = {}): LessonWord {
  return {
    id: i,
    text_en: `word${String.fromCharCode(97 + (i % 26))}${i}`.replace(
      /\d/g,
      (d) => 'abcdefghij'[Number(d)] as string,
    ),
    translations_ru: [`перевод${i}`],
    part_of_speech: i % 2 ? 'noun' : 'verb',
    level: levels[i % 3] as Level,
    audio_url: `https://cdn/a/${i}.mp3`,
    example: null,
    ...overrides,
  };
}
const pool: DistractorWord[] = Array.from({ length: 60 }, (_, i) => {
  const w = makeWord(i + 100);
  return {
    id: w.id,
    text_en: w.text_en,
    translation: w.translations_ru[0] as string,
    part_of_speech: w.part_of_speech,
    level: w.level,
  };
});

describe('buildWordsLesson (BE-10)', () => {
  const words = Array.from({ length: 10 }, (_, i) =>
    makeWord(i, {
      example: {
        text_en: `I like the ${makeWord(i).text_en} a lot.`,
        text_ru: 'Мне нравится.',
        audio_url: null,
      },
    }),
  );
  const items = buildWordsLesson(words, pool, seededRng(7));

  it('10 слов → 20 заданий: первые 10 — узнавание, последние 10 — воспроизведение', () => {
    expect(items).toHaveLength(20);
    expect(
      items.slice(0, 10).every((i) => (RECOGNITION_TYPES as readonly string[]).includes(i.type)),
    ).toBe(true);
    expect(
      items.slice(10).every((i) => (PRODUCTION_TYPES as readonly string[]).includes(i.type)),
    ).toBe(true);
    expect(new Set(items.slice(0, 10).map((i) => i.wordId)).size).toBe(10);
  });

  it('узнавание идёт блоками по 5 слов, воспроизведение — вне блоков', () => {
    expect(items.slice(0, 5).every((i) => i.block === 0 && (i.wordId as number) < 5)).toBe(true);
    expect(items.slice(5, 10).every((i) => i.block === 1 && (i.wordId as number) >= 5)).toBe(true);
    expect(items.slice(10).every((i) => i.block === null)).toBe(true);
  });

  it('spell_letters — только для слов из 3–10 букв', () => {
    const long = makeWord(1, { text_en: 'information', example: null });
    const short = makeWord(2, { text_en: 'go', example: null });
    const lesson = buildWordsLesson([long, short], pool, seededRng(3));
    expect(lesson.map((i) => i.type)).not.toContain('spell_letters');
    // Воспроизведение неприменимо — запасной вариант: выбор английского слова по переводу.
    expect(lesson.slice(2).every((i) => i.type === 'choice_ru_en')).toBe(true);
  });

  it('payload не содержит правильного ответа в явном виде', () => {
    for (const item of items) {
      const json = JSON.stringify(item.payload);
      if (item.type === 'choice_ru_en' || item.type === 'listening') {
        expect(item.payload.options).toContain(item.correctAnswers[0]);
      }
      if (item.type === 'spell_letters') expect(json).not.toContain(`"${item.correctAnswers[0]}"`);
      if (item.type === 'fill_gap') {
        expect(item.payload.prompt).toContain('___');
        expect(item.payload.prompt).not.toContain(item.correctAnswers[0]);
      }
    }
  });

  it('дистракторы не совпадают по переводу с правильным ответом (1000 заданий)', () => {
    const rng = seededRng(99);
    for (let n = 0; n < 100; n++) {
      const ws = Array.from({ length: 10 }, (_, i) => makeWord(i + n * 10));
      for (const item of buildWordsLesson(ws, pool, rng)) {
        const word = ws.find((w) => w.id === item.wordId) as LessonWord;
        if (item.type === 'choice_en_ru') {
          const wrong = (item.payload.options ?? []).filter((o) => o !== word.translations_ru[0]);
          expect(wrong).toHaveLength(3);
          for (const o of wrong) expect(word.translations_ru).not.toContain(o);
        }
        if (item.payload.options)
          expect(new Set(item.payload.options).size).toBe(item.payload.options.length);
      }
    }
  });

  it('без аудио нет listening, без примера нет fill_gap', () => {
    const bare = Array.from({ length: 6 }, (_, i) =>
      makeWord(i, { audio_url: null, example: null }),
    );
    const types = buildWordsLesson(bare, pool, seededRng(1)).map((i) => i.type);
    expect(types).not.toContain('listening');
    expect(types).not.toContain('fill_gap');
  });

  it('словосочетание не собирается из букв', () => {
    const phrase = makeWord(1, {
      text_en: 'look after',
      example: {
        text_en: 'I look after my sister.',
        text_ru: 'Я присматриваю за сестрой.',
        audio_url: null,
      },
    });
    const items2 = buildWordsLesson([phrase, makeWord(2, { example: null })], pool, seededRng(2));
    expect(items2.find((i) => i.wordId === 1 && i.type === 'spell_letters')).toBeUndefined();
  });
});

describe('Повторение и повтор ошибки', () => {
  it('нестабильные слова и низкая точность → узнавание', () => {
    const ws = Array.from({ length: 6 }, (_, i) => ({ ...makeWord(i), stability: i < 3 ? 1 : 10 }));
    const items = buildReviewLesson(ws, pool, 0.9, seededRng(3));
    expect(items).toHaveLength(6);
    expect(
      items.slice(0, 3).every((i) => (RECOGNITION_TYPES as readonly string[]).includes(i.type)),
    ).toBe(true);
    expect(
      items.slice(3).every((i) => (PRODUCTION_TYPES as readonly string[]).includes(i.type)),
    ).toBe(true);
    const weak = buildReviewLesson(ws, pool, 0.5, seededRng(3));
    expect(weak.every((i) => (RECOGNITION_TYPES as readonly string[]).includes(i.type))).toBe(true);
  });

  it('повтор — другого типа и помечен is_retry', () => {
    const w = makeWord(5);
    for (const failed of ['choice_en_ru', 'choice_ru_en', 'listening', 'spell_letters'] as const) {
      const retry = buildRetryItem(w, failed, pool, seededRng(4));
      expect(retry.type).not.toBe(failed);
      expect(retry.isRetry).toBe(true);
      expect(retry.wordId).toBe(5);
    }
  });
});

describe('Грамматика', () => {
  const ex = (
    id: number,
    lesson: number,
    type: 'choose_form' | 'word_order' | 'find_error' | 'translate_choice',
  ) => ({
    id,
    lesson_id: lesson,
    type,
    prompt: 'p',
    options: type === 'word_order' ? ['I', 'work', 'hard'] : ['a', 'b', 'c'],
    answers: type === 'word_order' ? ['I work hard'] : ['a'],
    explanation: 'e',
    rule_anchor: 'formula',
  });

  it('публичный payload по типам', () => {
    const items = buildGrammarItems(
      [ex(1, 1, 'choose_form'), ex(2, 1, 'word_order'), ex(3, 1, 'find_error')],
      seededRng(5),
    );
    expect(items[0]?.payload.options).toHaveLength(3);
    expect(items[1]?.payload.tokens?.join(' ')).not.toBe('I work hard');
    expect(items[2]?.payload.tokens).toEqual(['a', 'b', 'c']);
    expect(items[0]).toMatchObject({ lessonId: 1, ruleAnchor: 'formula', correctAnswers: ['a'] });
  });

  it('10 из пула и смешанная практика из ≥ 3 уроков', () => {
    const lessonPool = Array.from({ length: 16 }, (_, i) => ex(i, 1, 'choose_form'));
    expect(new Set(pickLessonExercises(lessonPool, 10, seededRng(1)).map((e) => e.id)).size).toBe(
      10,
    );
    const mixedPool = [1, 2, 3, 4].flatMap((l) =>
      Array.from({ length: 16 }, (_, i) => ex(l * 100 + i, l, 'choose_form')),
    );
    const mixed = pickMixedExercises(mixedPool, 10, seededRng(2));
    expect(mixed).toHaveLength(10);
    expect(new Set(mixed.map((e) => e.lesson_id)).size).toBeGreaterThanOrEqual(3);
    expect(pickMixedExercises(mixedPool.slice(0, 4), 10, seededRng(2))).toHaveLength(4);
  });

  it('урок: квоты типов 3/3/2/2 и сначала невиданные упражнения', () => {
    const types = ['choose_form', 'word_order', 'find_error', 'translate_choice'] as const;
    const lessonPool = Array.from({ length: 16 }, (_, i) =>
      ex(i, 1, types[i % 4] as (typeof types)[number]),
    );
    const picked = pickLessonExercises(lessonPool, 10, seededRng(3));
    const count = (t: string) => picked.filter((e) => e.type === t).length;
    expect([
      count('choose_form'),
      count('word_order'),
      count('find_error'),
      count('translate_choice'),
    ]).toEqual([3, 3, 2, 2]);
    const seen = new Set(picked.map((e) => e.id));
    const second = pickLessonExercises(lessonPool, 10, seededRng(4), seen);
    // Невиданных 6 — все они попадают в следующую попытку.
    expect(
      lessonPool.filter((e) => !seen.has(e.id)).every((e) => second.some((p) => p.id === e.id)),
    ).toBe(true);
    // Нехватка типа добирается другими.
    expect(
      pickLessonExercises(
        lessonPool.filter((e) => e.type === 'choose_form'),
        10,
        seededRng(5),
      ),
    ).toHaveLength(4);
  });

  it('смешанная практика: ≤ 4 из урока, слабые уроки первыми', () => {
    const mixedPool = [1, 2, 3, 4].flatMap((l) =>
      Array.from({ length: 16 }, (_, i) => ex(l * 100 + i, l, 'choose_form')),
    );
    const mixed = pickMixedExercises(mixedPool, 10, seededRng(6), [4, 3]);
    const per = (l: number) => mixed.filter((e) => e.lesson_id === l).length;
    expect(Math.max(per(1), per(2), per(3), per(4))).toBeLessThanOrEqual(4);
    expect(per(4)).toBeGreaterThanOrEqual(per(1));
    // Два пройденных урока: ограничение снимается, урок всё равно из 10 упражнений.
    expect(
      pickMixedExercises(
        mixedPool.filter((e) => e.lesson_id <= 2),
        10,
        seededRng(7),
      ),
    ).toHaveLength(10);
  });
});

describe('findWordForm и дистракторы', () => {
  it.each([
    ['I eat apples.', 'apple', 'apples'],
    ['She goes home.', 'go', 'goes'],
    ['He is studying.', 'study', 'studying'],
    ['We moved.', 'move', 'moved'],
    ['Please look after him.', 'look after', 'look after'],
    ['Nothing here.', 'apple', null],
  ])('%s / %s → %s', (sentence, word, form) => {
    expect(findWordForm(sentence, word)).toBe(form);
  });

  it('предпочитает ту же часть речи и уровень не выше', () => {
    const w = makeWord(1, { part_of_speech: 'noun', level: 'A1' });
    const d = pickDistractors(w, pool, seededRng(8));
    expect(d).toHaveLength(3);
    for (const x of d) expect(x.part_of_speech).toBe('noun');
    for (const x of d) expect(x.level).toBe('A1');
  });
});
