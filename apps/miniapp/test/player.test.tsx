import type { AnswerResponse, Attempt, FinishResponse } from '@english-bot/api-contract/client';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/client';
import PlayerPage from '../src/pages/player/PlayerPage';
import { apiMock, resetApiMock, trackerMock } from './helpers/api-mock';
import { currentPath, renderAt } from './helpers/render';

vi.mock('../src/api/instance', async () => {
  const m = await import('./helpers/api-mock');
  return { api: m.apiMock, tracker: m.trackerMock, appSession: { id: 'x' } };
});

const attempt: Attempt = {
  attempt_id: 7,
  kind: 'words',
  topic_id: 1,
  lesson_id: null,
  section_id: null,
  status: 'active',
  started_at: '2026-12-13T10:00:00Z',
  expires_at: '2026-12-14T10:00:00Z',
  intro_cards: [
    {
      word_id: 1,
      block: 0,
      text_en: 'apple',
      ipa: '/ˈæp.əl/',
      translations_ru: ['яблоко'],
      part_of_speech: 'noun',
      audio_url: null,
      image_url: null,
      example: { text_en: 'I eat an apple.', text_ru: 'Я ем яблоко.', audio_url: null },
    },
  ],
  items: [
    {
      item_id: 11,
      position: 1,
      type: 'choice_en_ru',
      word_id: 1,
      exercise_id: null,
      is_retry: false,
      block: 0,
      payload: { prompt: 'apple', options: ['яблоко', 'груша', 'слива', 'вишня'] },
    },
  ],
  answered: [],
  progress: { answered: 0, total: 1 },
};

const answer = (over: Partial<AnswerResponse> = {}): AnswerResponse => ({
  item_id: 11,
  is_correct: true,
  with_typo: false,
  correct_answer: 'яблоко',
  explanation: null,
  rule_ref: null,
  xp_eligible: true,
  retry_item: null,
  progress: { answered: 1, total: 1 },
  ...over,
});

const finish: FinishResponse = {
  attempt_id: 7,
  kind: 'words',
  correct: 1,
  total: 1,
  accuracy: 1,
  passed: true,
  xp_earned: 12,
  xp_capped: false,
  words_introduced: [{ id: 1, text_en: 'apple' }],
  words_learned: [],
  streak: { current: 3, best: 3, increased: true },
  daily_goal: { minutes_done: 4, minutes_target: 10, met: false },
};

const routes = [{ path: '/lesson', element: <PlayerPage /> }];

beforeEach(() => {
  resetApiMock();
  apiMock.get.mockImplementation(async (path: string) => {
    if (path === '/sessions/active') return { attempt };
    throw new Error(`unexpected GET ${path}`);
  });
});

describe('PlayerPage', () => {
  it('карточка знакомства → задание → обратная связь → итоги', async () => {
    apiMock.post.mockImplementation(async (path: string, body: unknown) => {
      if (path === '/sessions/7/answers') {
        expect(body).toMatchObject({ item_id: 11, answer: 'яблоко' });
        return answer();
      }
      if (path === '/sessions/7/finish') return finish;
      throw new Error(`unexpected POST ${path}`);
    });
    renderAt('/lesson', routes);

    expect(await screen.findByTestId('intro-card')).toHaveTextContent('apple');
    expect(screen.getByText('I eat an apple.')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('main-action'));

    const options = await screen.findAllByTestId('option');
    fireEvent.click(options[0] as HTMLElement);
    expect(await screen.findByTestId('feedback')).toHaveTextContent('Верно!');
    fireEvent.click(screen.getByTestId('main-action'));

    expect(await screen.findByTestId('lesson-result')).toBeInTheDocument();
    expect(screen.getByTestId('result-xp')).toHaveTextContent('+12');
    expect(screen.getByTestId('result-accuracy')).toHaveTextContent('100%');
    expect(screen.getByText('Серия +1!')).toBeInTheDocument();
    expect(trackerMock.screen).toHaveBeenCalledWith('lesson_result');
  });

  it('при ошибке показывает правильный ответ и объяснение, а повтор ставит в конец', async () => {
    const retry = { ...attempt.items[0]!, item_id: 12, is_retry: true };
    apiMock.post.mockImplementation(async (path: string, body: { item_id: number }) => {
      if (path === '/sessions/7/answers' && body.item_id === 11) {
        return answer({
          is_correct: false,
          explanation: 'apple — яблоко',
          retry_item: retry,
          progress: { answered: 1, total: 2 },
        });
      }
      if (path === '/sessions/7/answers')
        return answer({ item_id: 12, progress: { answered: 2, total: 2 } });
      return finish;
    });
    renderAt('/lesson', routes);
    fireEvent.click(await screen.findByTestId('main-action'));
    fireEvent.click((await screen.findAllByTestId('option'))[1] as HTMLElement);
    const feedback = await screen.findByTestId('feedback');
    expect(feedback).toHaveTextContent('Неверно');
    expect(feedback).toHaveTextContent('Правильный ответ: яблоко');
    expect(feedback).toHaveTextContent('apple — яблоко');
    fireEvent.click(screen.getByTestId('main-action'));
    expect(await screen.findByTestId('player-progress')).toHaveTextContent('1 / 2');
    fireEvent.click((await screen.findAllByTestId('option'))[0] as HTMLElement);
    await screen.findByTestId('feedback');
    fireEvent.click(screen.getByTestId('main-action'));
    expect(await screen.findByTestId('lesson-result')).toBeInTheDocument();
    expect(apiMock.post).toHaveBeenCalledWith(
      '/sessions/7/answers',
      expect.objectContaining({ item_id: 12 }),
    );
  });

  it('при восстановлении не показывает карточки блока, в котором уже есть ответы', async () => {
    const restored: Attempt = {
      ...attempt,
      items: [
        ...attempt.items,
        { ...attempt.items[0]!, item_id: 13, position: 2, type: 'choice_ru_en' },
      ],
      answered: [
        { item_id: 11, block: 0, is_correct: true, answer: 'яблоко', correct_answer: 'яблоко' },
      ],
      progress: { answered: 1, total: 2 },
    };
    apiMock.get.mockResolvedValue({ attempt: restored });
    renderAt('/lesson', routes);
    expect(await screen.findByTestId('exercise-choice_ru_en')).toBeInTheDocument();
    expect(screen.queryByTestId('intro-card')).toBeNull();
  });

  it('устаревшая попытка (410) возвращает на главную с сообщением', async () => {
    apiMock.post.mockRejectedValue(new ApiError(410, 'ATTEMPT_EXPIRED', 'expired'));
    renderAt('/lesson', routes);
    fireEvent.click(await screen.findByTestId('main-action'));
    fireEvent.click((await screen.findAllByTestId('option'))[0] as HTMLElement);
    await waitFor(() => expect(currentPath).toBe('/'));
    expect(screen.getByRole('status')).toHaveTextContent('Урок устарел');
  });

  it('сбой сети при отправке ответа повторяется, затем предлагает «Повторить»', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      apiMock.post.mockRejectedValue(new ApiError(0, 'network', 'offline'));
      renderAt('/lesson', routes);
      fireEvent.click(await screen.findByTestId('main-action'));
      fireEvent.click((await screen.findAllByTestId('option'))[0] as HTMLElement);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(8000);
      });
      expect(apiMock.post).toHaveBeenCalledTimes(4);
      expect(await screen.findByRole('status')).toHaveTextContent('Не удалось отправить ответ');
      apiMock.post.mockResolvedValueOnce(answer());
      fireEvent.click(screen.getByText('Повторить'));
      expect(await screen.findByTestId('feedback')).toHaveTextContent('Верно!');
    } finally {
      vi.useRealTimers();
    }
  });

  it('без активной попытки уходит на главную', async () => {
    apiMock.get.mockResolvedValue({ attempt: null });
    renderAt('/lesson', routes);
    await waitFor(() => expect(currentPath).toBe('/'));
  });
});
