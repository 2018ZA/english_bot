import { describe, expect, it } from 'vitest';
import { decideAttribution, isLinkActive, parseReferralCode } from '../../src/domain/attribution';
import { applyLessonToStreak, displayStreak } from '../../src/domain/streak';
import { calculateLessonXp, isXpEligible, xpPerAnswer } from '../../src/domain/xp';
import {
  checkNickname,
  containsProfanity,
  generateAvatarSeed,
  generateNickname,
  ANIMALS,
} from '../../src/domain/nickname';
import { determineLevel, pickPlacementQuestions } from '../../src/domain/placement';
import { seededRng, randomInt, sample } from '../../src/domain/rng';
import { checkAnswer, editDistance } from '../../src/domain/answer-check';
import { buildDailyPlan, shouldSuggestLevelUp } from '../../src/domain/daily-plan';
import {
  decodeReachedAt,
  decodeXp,
  encodeScore,
  leaderboardKey,
  periodStart,
} from '../../src/domain/leaderboard';
import {
  addDays,
  dateRange,
  diffDays,
  localDate,
  startOfLocalDay,
  toIso,
} from '../../src/domain/time';

const rules = {
  new_word_correct: 10,
  review_correct: 5,
  grammar_correct: 10,
  lesson_bonus: 20,
  daily_cap: 2000,
  min_answer_ms: 300,
};

describe('XP (FR-P1, FR-P3, BE-12)', () => {
  it('урок слов: 17 × 10 + 20 = 190; повторение: 12 × 5 + 20 = 80', () => {
    expect(calculateLessonXp('words', 17, 0, rules)).toEqual({
      answersXp: 170,
      bonusXp: 20,
      total: 190,
      capped: false,
    });
    expect(calculateLessonXp('review', 12, 0, rules).total).toBe(80);
    expect(calculateLessonXp('grammar', 8, 0, rules).total).toBe(100);
    expect(xpPerAnswer('grammar_review', rules)).toBe(10);
  });
  it('лимит: при 1950 XP за день начисляется не больше 50', () => {
    expect(calculateLessonXp('words', 17, 1950, rules)).toEqual({
      answersXp: 50,
      bonusXp: 0,
      total: 50,
      capped: true,
    });
    expect(calculateLessonXp('words', 1, 2500, rules)).toMatchObject({ total: 0, capped: true });
  });
  it('xp_eligible: быстрые ответы, повтор, неверный ответ', () => {
    const base = {
      isCorrect: true,
      timeMs: 1500,
      serverGapMs: 2000,
      isRetry: false,
      minAnswerMs: 300,
    };
    expect(isXpEligible(base)).toBe(true);
    expect(isXpEligible({ ...base, serverGapMs: null })).toBe(true);
    expect(isXpEligible({ ...base, timeMs: 200 })).toBe(false);
    expect(isXpEligible({ ...base, serverGapMs: 100 })).toBe(false);
    expect(isXpEligible({ ...base, isRetry: true })).toBe(false);
    expect(isXpEligible({ ...base, isCorrect: false })).toBe(false);
  });
});

describe('Streak (FR-P4, BE-12, BE-13)', () => {
  it('уроки 1, 2, 3 декабря → 3; урок 5 декабря → 1', () => {
    let s = { current: 0, best: 0, lastDate: null as string | null };
    for (const d of ['2026-12-01', '2026-12-02', '2026-12-03']) s = applyLessonToStreak(s, d);
    expect(s).toMatchObject({ current: 3, best: 3 });
    const again = applyLessonToStreak(s, '2026-12-03');
    expect(again).toMatchObject({ current: 3, changed: false, increased: false });
    expect(applyLessonToStreak(s, '2026-12-05')).toMatchObject({
      current: 1,
      best: 3,
      reset: true,
    });
  });
  it('отображение: пропуск 2 дней → 0; вчера → at_risk', () => {
    const s = { current: 5, best: 9, lastDate: '2026-12-10' };
    expect(displayStreak(s, '2026-12-13')).toEqual({ current: 0, atRisk: false });
    expect(displayStreak(s, '2026-12-11')).toEqual({ current: 5, atRisk: true });
    expect(displayStreak(s, '2026-12-10')).toEqual({ current: 5, atRisk: false });
    expect(displayStreak({ current: 0, best: 0, lastDate: null }, '2026-12-10')).toEqual({
      current: 0,
      atRisk: false,
    });
  });
  it('граница дня по поясу пользователя: 23:30 и 00:30 по Москве — разные дни', () => {
    expect(localDate(new Date('2026-12-01T20:30:00Z'), 'Europe/Moscow')).toBe('2026-12-01');
    expect(localDate(new Date('2026-12-01T21:30:00Z'), 'Europe/Moscow')).toBe('2026-12-02');
  });
});

describe('Атрибуция (BE-04)', () => {
  const now = new Date('2026-12-13T00:00:00Z');
  const active = { id: 7, status: 'active' as const, expiresAt: null };
  it('разбор start_param', () => {
    expect(parseReferralCode('ref_ed_dec12x')).toBe('ed_dec12x');
    expect(parseReferralCode('ref_ab')).toBeNull();
    expect(parseReferralCode('promo')).toBeNull();
    expect(parseReferralCode(null)).toBeNull();
  });
  it('новый по активной ссылке → referral + open + signup', () => {
    expect(decideAttribution(true, active, now)).toEqual({
      recordOpen: true,
      recordSignup: true,
      assign: { source: 'referral', referralLinkId: 7 },
    });
  });
  it('новый по приостановленной/истёкшей → organic_inactive_link, открытие засчитано', () => {
    for (const link of [
      { ...active, status: 'paused' as const },
      { ...active, expiresAt: new Date('2026-12-01') },
    ]) {
      expect(decideAttribution(true, link, now)).toEqual({
        recordOpen: true,
        recordSignup: false,
        assign: { source: 'organic_inactive_link', referralLinkId: null },
      });
    }
    expect(isLinkActive({ ...active, status: 'archived' }, now)).toBe(false);
  });
  it('существующий пользователь: только открытие, источник не меняется', () => {
    expect(decideAttribution(false, active, now)).toEqual({
      recordOpen: true,
      recordSignup: false,
      assign: null,
    });
    expect(decideAttribution(false, null, now)).toEqual({
      recordOpen: false,
      recordSignup: false,
      assign: null,
    });
  });
  it('новый без ссылки → organic', () => {
    expect(decideAttribution(true, null, now).assign).toEqual({
      source: 'organic',
      referralLinkId: null,
    });
  });
});

describe('Псевдоним (BE-03, BE-05, FR-R3)', () => {
  it('генерация «Животное-NNNN»', () => {
    const rng = seededRng(1);
    for (let i = 0; i < 50; i++) {
      const n = generateNickname(rng);
      expect(n).toMatch(/^[А-ЯЁ][а-яё-]*-\d{4}$/);
      expect(checkNickname(n)).toBe('ok');
    }
    expect(ANIMALS).toHaveLength(50);
    expect(new Set(ANIMALS).size).toBe(50);
    expect(generateAvatarSeed(rng)).toMatch(/^[0-9a-f]{6}$/);
  });
  it('формат и фильтр лексики', () => {
    expect(checkNickname('ab')).toBe('invalid');
    expect(checkNickname('Lisa!')).toBe('invalid');
    expect(checkNickname('Сука-1234')).toBe('profanity');
    expect(checkNickname('FuckBoy')).toBe('profanity');
    expect(containsProfanity('cyka')).toBe(true);
    for (const ok of ['Сова', 'Зебра-0001', 'Ястреб', 'Мандарин', 'Хлебушек'])
      expect(containsProfanity(ok)).toBe(false);
  });
});

describe('Стартовый тест (BE-06)', () => {
  it.each([
    [{ A1: 4, A2: 3, B1: 3 }, 'B1'],
    [{ A1: 3, A2: 2, B1: 2 }, 'B1'],
    [{ A1: 3, A2: 2, B1: 1 }, 'A2'],
    [{ A1: 3, A2: 1, B1: 3 }, 'A1'],
    [{ A1: 2, A2: 3, B1: 3 }, 'A1'],
    [{ A1: 0, A2: 0, B1: 0 }, 'A1'],
  ] as const)('%o → %s', (correct, level) => {
    expect(determineLevel(correct)).toBe(level);
  });
  it('распределение 4/3/3 и ошибка при нехватке пула', () => {
    const pool = [...Array(6)].flatMap((_, i) =>
      (['A1', 'A2', 'B1'] as const).map((level) => ({ id: `${level}${i}`, level })),
    );
    const picked = pickPlacementQuestions(pool, seededRng(3));
    expect(picked.filter((q) => q.level === 'A1')).toHaveLength(4);
    expect(picked.filter((q) => q.level === 'B1')).toHaveLength(3);
    expect(() => pickPlacementQuestions(pool.filter((q) => q.level !== 'B1'))).toThrow();
  });
});

describe('Проверка ответов (BE-11)', () => {
  it("нормализация: « Яблоко » и «яблоко», I’m и I'm", () => {
    expect(checkAnswer('choice_en_ru', ' Яблоко ', ['яблоко']).isCorrect).toBe(true);
    expect(checkAnswer('fill_gap', 'I’m', ["I'm"]).isCorrect).toBe(true);
    expect(checkAnswer('choose_form', 'go', ['goes']).isCorrect).toBe(false);
  });
  it('одна опечатка прощается только при вводе и для слов от 5 букв', () => {
    expect(checkAnswer('fill_gap', 'aple', ['apple'])).toEqual({ isCorrect: true, withTypo: true });
    expect(checkAnswer('fill_gap', 'recieve', ['receive'])).toEqual({
      isCorrect: true,
      withTypo: true,
    });
    // Короткие слова и другие типы заданий — без допуска.
    expect(checkAnswer('fill_gap', 'cst', ['cat']).isCorrect).toBe(false);
    expect(checkAnswer('spell_letters', 'aple', ['apple']).isCorrect).toBe(false);
    expect(checkAnswer('choose_form', 'gose', ['goes']).isCorrect).toBe(false);
    // Введено другое существующее слово — это ошибка, а не опечатка.
    expect(checkAnswer('fill_gap', 'from', ['form'], (w) => w === 'from').isCorrect).toBe(false);
    expect(checkAnswer('fill_gap', 'quite', ['quiet'], (w) => w === 'quite').isCorrect).toBe(false);
    expect(checkAnswer('fill_gap', 'eats', ['eat']).isCorrect).toBe(false);
    expect(checkAnswer('fill_gap', '', ['apple']).isCorrect).toBe(false);
    expect(editDistance('kitten', 'sitting')).toBe(3);
    expect(editDistance('ab', 'ba')).toBe(1);
    expect(editDistance('a', 'a')).toBe(0);
  });
});

describe('План дня (BE-13, ТЗ 15.3)', () => {
  const base = {
    dailyGoalMin: 10 as const,
    reviewDue: 14,
    recommendedTopicId: 3,
    nextGrammarLessonId: 12,
    grammarReviewSectionId: null,
  };
  it('повторение → слова → грамматика', () => {
    expect(buildDailyPlan(base)).toEqual([
      { step: 'review', count: 14 },
      { step: 'words', topic_id: 3, count: 10 },
      { step: 'grammar', lesson_id: 12 },
    ]);
  });
  it('51 слово к повторению — без новых слов; цель 15 → count 15', () => {
    expect(buildDailyPlan({ ...base, reviewDue: 51 }).map((s) => s.step)).toEqual([
      'review',
      'grammar',
    ]);
    expect(buildDailyPlan({ ...base, reviewDue: 0, dailyGoalMin: 15 })[0]).toEqual({
      step: 'words',
      topic_id: 3,
      count: 15,
    });
  });
  it('шкала методиста: 21–50 к повторению → 3/5/8 новых слов', () => {
    expect(buildDailyPlan({ ...base, reviewDue: 20 })[1]).toEqual({
      step: 'words',
      topic_id: 3,
      count: 10,
    });
    expect(buildDailyPlan({ ...base, reviewDue: 21, dailyGoalMin: 5 })[1]).toEqual({
      step: 'words',
      topic_id: 3,
      count: 3,
    });
    expect(buildDailyPlan({ ...base, reviewDue: 50 })[1]).toEqual({
      step: 'words',
      topic_id: 3,
      count: 5,
    });
    expect(buildDailyPlan({ ...base, reviewDue: 30, dailyGoalMin: 15 })[1]).toEqual({
      step: 'words',
      topic_id: 3,
      count: 8,
    });
  });
  it('пора смешанной практики — она вместо нового урока грамматики', () => {
    expect(buildDailyPlan({ ...base, grammarReviewSectionId: 2 }).at(-1)).toEqual({
      step: 'grammar_review',
      section_id: 2,
    });
  });
  it('все уроки пройдены → смешанная практика', () => {
    expect(
      buildDailyPlan({
        ...base,
        reviewDue: 0,
        recommendedTopicId: null,
        nextGrammarLessonId: null,
        grammarReviewSectionId: 1,
      }),
    ).toEqual([{ step: 'grammar_review', section_id: 1 }]);
  });
  it('предложение уровня', () => {
    expect(shouldSuggestLevelUp([0.95, 0.92, 0.91])).toBe(true);
    expect(shouldSuggestLevelUp([0.95, 0.9, 0.99])).toBe(false);
    expect(shouldSuggestLevelUp([0.95])).toBe(false);
  });
});

describe('Рейтинг (BE-15)', () => {
  const now = new Date('2026-12-13T11:00:00Z'); // воскресенье
  it('начала периодов по Москве', () => {
    expect(periodStart('week', now).date).toBe('2026-12-07');
    expect(periodStart('month', now).date).toBe('2026-12-01');
    expect(periodStart('all', now).date).toBe('2026-01-01');
    expect(periodStart('week', new Date('2026-12-13T21:00:00Z')).date).toBe('2026-12-14');
    expect(leaderboardKey('week', now)).toBe('lb:week:2026-12-07');
    expect(leaderboardKey('month', now)).toBe('lb:month:2026-12');
    expect(leaderboardKey('all', now)).toBe('lb:all');
  });
  it('при равном XP выше тот, кто набрал раньше', () => {
    const start = periodStart('week', now).instant;
    const early = encodeScore(100, new Date('2026-12-08T10:00:00Z'), start);
    const late = encodeScore(100, new Date('2026-12-09T10:00:00Z'), start);
    expect(early).toBeGreaterThan(late);
    expect(encodeScore(101, new Date('2026-12-12T10:00:00Z'), start)).toBeGreaterThan(early);
    expect(decodeXp(early)).toBe(100);
    expect(decodeReachedAt(early, start).toISOString()).toBe('2026-12-08T10:00:00.000Z');
  });
});

describe('time & rng', () => {
  it('даты', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(diffDays('2026-12-01', '2026-12-15')).toBe(14);
    expect(dateRange('2026-12-01', '2026-12-03')).toEqual([
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
    ]);
    expect(startOfLocalDay('2026-12-13', 'Europe/Moscow').toISOString()).toBe(
      '2026-12-12T21:00:00.000Z',
    );
    expect(toIso(new Date('2026-12-13T11:00:00.123Z'))).toBe('2026-12-13T11:00:00Z');
  });
  it('seededRng детерминирован', () => {
    const a = seededRng(42);
    const b = seededRng(42);
    expect([a(), a()]).toEqual([b(), b()]);
    expect(randomInt(1, 1, a)).toBe(1);
    expect(sample([1, 2, 3], 2, a)).toHaveLength(2);
  });
});
