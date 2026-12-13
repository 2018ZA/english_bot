import type { Attempt, AttemptItem, IntroCard } from '@english-bot/api-contract/client';
import { describe, expect, it, vi } from 'vitest';
import {
  advance,
  initialState,
  markIntroShown,
  pendingIntro,
  sentenceFromTokens,
  withRetry,
} from '../src/pages/player/state';

const item = (id: number, block: number | null, position = id): AttemptItem => ({
  item_id: id,
  position,
  type: 'choice_en_ru',
  word_id: id,
  exercise_id: null,
  is_retry: false,
  block,
  payload: { prompt: `w${id}`, options: ['a', 'b'] },
});

const card = (wordId: number, block: number): IntroCard => ({
  word_id: wordId,
  block,
  text_en: `w${wordId}`,
  ipa: '',
  translations_ru: ['т'],
  part_of_speech: 'noun',
  audio_url: null,
  image_url: null,
  example: null,
});

const attempt = (over: Partial<Attempt> = {}): Attempt => ({
  attempt_id: 7,
  kind: 'words',
  topic_id: 1,
  lesson_id: null,
  section_id: null,
  status: 'active',
  started_at: '2026-12-13T10:00:00Z',
  expires_at: '2026-12-14T10:00:00Z',
  intro_cards: [card(1, 0), card(2, 0), card(3, 1)],
  items: [item(3, 0, 3), item(1, 0, 1), item(2, 0, 2), item(4, 1, 4)],
  answered: [],
  progress: { answered: 0, total: 4 },
  ...over,
});

describe('initialState', () => {
  it('сортирует очередь по позиции и пропускает отвеченные задания', () => {
    const s = initialState(
      attempt({
        answered: [{ item_id: 1, block: 0, is_correct: true, answer: 'a', correct_answer: 'a' }],
      }),
    );
    expect(s.queue.map((i) => i.item_id)).toEqual([2, 3, 4]);
    expect([...s.shownBlocks]).toEqual([0]);
  });
});

describe('pendingIntro', () => {
  it('показывает карточки блока перед его первым заданием один раз', () => {
    const a = attempt();
    let s = initialState(a);
    expect(pendingIntro(s, a.intro_cards).map((c) => c.word_id)).toEqual([1, 2]);
    s = markIntroShown(s, 0);
    expect(pendingIntro(s, a.intro_cards)).toEqual([]);
  });

  it('у заданий без блока (повторение) карточек нет', () => {
    const a = attempt({ items: [item(9, null)], intro_cards: [] });
    expect(pendingIntro(initialState(a), a.intro_cards)).toEqual([]);
  });
});

describe('advance', () => {
  it('ставит повтор ошибки в конец очереди и обновляет прогресс', () => {
    const s = initialState(attempt());
    const retry = { ...item(10, 0), is_retry: true };
    const next = advance(s, retry, { answered: 1, total: 5 });
    expect(next.queue.map((i) => i.item_id)).toEqual([2, 3, 4, 10]);
    expect(next.progress).toEqual({ answered: 1, total: 5 });
  });

  it('не дублирует повтор, если он уже в очереди', () => {
    const s = initialState(attempt());
    const next = advance(s, item(4, 1), { answered: 1, total: 4 });
    expect(next.queue.map((i) => i.item_id)).toEqual([2, 3, 4]);
  });
});

describe('sentenceFromTokens', () => {
  it('собирает предложение с заглавной буквы', () => {
    expect(sentenceFromTokens(['she', 'goes', 'to', 'work'])).toBe('She goes to work');
    expect(sentenceFromTokens([])).toBe('');
  });
});

describe('withRetry', () => {
  it('повторяет временные ошибки с задержками 1, 2, 4 с', async () => {
    const sleep = vi.fn(async () => undefined);
    const fn = vi
      .fn()
      .mockRejectedValueOnce(new Error('net'))
      .mockRejectedValueOnce(new Error('net'))
      .mockResolvedValue('ok');
    await expect(withRetry(fn, () => true, [1000, 2000, 4000], sleep)).resolves.toBe('ok');
    expect(sleep.mock.calls.map((c: unknown[]) => c[0])).toEqual([1000, 2000]);
  });

  it('сдаётся после всех попыток и не повторяет постоянные ошибки', async () => {
    const sleep = vi.fn(async () => undefined);
    const always = vi.fn().mockRejectedValue(new Error('net'));
    await expect(withRetry(always, () => true, [1, 2, 4], sleep)).rejects.toThrow('net');
    expect(always).toHaveBeenCalledTimes(4);
    const permanent = vi.fn().mockRejectedValue(new Error('422'));
    await expect(withRetry(permanent, () => false, [1, 2, 4], sleep)).rejects.toThrow('422');
    expect(permanent).toHaveBeenCalledTimes(1);
  });
});
