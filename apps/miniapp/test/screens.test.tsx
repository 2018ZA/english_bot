import type {
  LeaderboardResponse,
  OnboardingResponse,
  User,
} from '@english-bot/api-contract/client';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/client';
import { LearnPage } from '../src/pages/LearnPage';
import LeaderboardPage from '../src/pages/LeaderboardPage';
import OnboardingPage from '../src/pages/OnboardingPage';
import SettingsPage from '../src/pages/SettingsPage';
import TopicPage, { groupByLevel } from '../src/pages/TopicPage';
import { useApp } from '../src/store/app';
import { apiMock, resetApiMock } from './helpers/api-mock';
import { currentPath, renderAt } from './helpers/render';

vi.mock('../src/api/instance', async () => {
  const m = await import('./helpers/api-mock');
  return { api: m.apiMock, tracker: m.trackerMock, appSession: { id: 'x' } };
});

const user: User = {
  id: 1,
  nickname: 'Vasya',
  avatar_seed: 'seed',
  role: 'user',
  level: 'A1',
  goal: 'travel',
  daily_goal_min: 10,
  timezone: 'Europe/Moscow',
  reminder_time: null,
  reminders_enabled: false,
  leaderboard_visible: true,
  onboarding_completed: true,
  xp_total: 100,
  streak: { current: 1, best: 2 },
  features: { reminders: false },
};

beforeEach(() => {
  resetApiMock();
  useApp.getState().reset();
});

describe('SettingsPage', () => {
  beforeEach(() => apiMock.get.mockResolvedValue(user));

  it('отправляет только изменённое поле; «Сохранить» неактивна без изменений', async () => {
    apiMock.patch.mockResolvedValue({ ...user, leaderboard_visible: false });
    renderAt('/settings', [{ path: '/settings', element: <SettingsPage /> }]);
    const save = await screen.findByTestId('main-action');
    expect(save).toBeDisabled();
    fireEvent.click(screen.getByTestId('leaderboard-visible'));
    expect(save).toBeEnabled();
    fireEvent.click(save);
    await waitFor(() =>
      expect(apiMock.patch).toHaveBeenCalledWith('/me', { leaderboard_visible: false }),
    );
    expect(await screen.findByRole('status')).toHaveTextContent('Сохранено');
  });

  it('показывает NICKNAME_TAKEN под полем псевдонима', async () => {
    apiMock.patch.mockRejectedValue(new ApiError(409, 'NICKNAME_TAKEN', 'taken'));
    renderAt('/settings', [{ path: '/settings', element: <SettingsPage /> }]);
    fireEvent.change(await screen.findByTestId('nickname'), { target: { value: 'Petya' } });
    fireEvent.click(screen.getByTestId('main-action'));
    await waitFor(() =>
      expect(screen.getByTestId('nickname-error')).toHaveTextContent('Такой псевдоним уже занят'),
    );
    expect(apiMock.patch).toHaveBeenCalledWith('/me', { nickname: 'Petya' });
  });

  it('не даёт сохранить некорректный псевдоним', async () => {
    renderAt('/settings', [{ path: '/settings', element: <SettingsPage /> }]);
    fireEvent.change(await screen.findByTestId('nickname'), { target: { value: 'ab' } });
    expect(screen.getByTestId('main-action')).toBeDisabled();
  });

  it('скрывает напоминания, пока выключен флаг features.reminders', async () => {
    renderAt('/settings', [{ path: '/settings', element: <SettingsPage /> }]);
    await screen.findByTestId('nickname');
    expect(screen.queryByTestId('reminders-enabled')).toBeNull();
  });

  it('удаление аккаунта требует подтверждения', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderAt('/settings', [{ path: '/settings', element: <SettingsPage /> }]);
    fireEvent.click(await screen.findByTestId('delete-account'));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('без возможности восстановления'));
    expect(apiMock.delete).not.toHaveBeenCalled();
    confirm.mockReturnValue(true);
    apiMock.delete.mockResolvedValue(null);
    fireEvent.click(screen.getByTestId('delete-account'));
    await waitFor(() => expect(apiMock.delete).toHaveBeenCalledWith('/me', { confirm: true }));
  });
});

describe('LeaderboardPage', () => {
  const board = (over: Partial<LeaderboardResponse> = {}): LeaderboardResponse => ({
    period: 'week',
    period_start: '2026-12-07',
    updated_at: '2026-12-13T10:00:00Z',
    items: [
      { rank: 1, nickname: 'Top', avatar_seed: 'a', xp: 900, is_me: false },
      { rank: 2, nickname: 'Second', avatar_seed: 'b', xp: 500, is_me: false },
    ],
    me: { rank: 412, xp: 230, hidden: false },
    ...over,
  });

  it('по умолчанию неделя; своя строка вне топа закреплена внизу', async () => {
    apiMock.get.mockResolvedValue(board());
    renderAt('/leaderboard', [{ path: '/leaderboard', element: <LeaderboardPage /> }]);
    expect(await screen.findByTestId('leaderboard-pinned')).toHaveTextContent('412');
    expect(apiMock.get).toHaveBeenCalledWith('/leaderboard?period=week');
    fireEvent.click(screen.getByRole('tab', { name: 'Месяц' }));
    await waitFor(() => expect(apiMock.get).toHaveBeenCalledWith('/leaderboard?period=month'));
  });

  it('скрытый пользователь видит ссылку на настройки', async () => {
    apiMock.get.mockResolvedValue(board({ me: { rank: null, xp: 0, hidden: true } }));
    renderAt('/leaderboard', [{ path: '/leaderboard', element: <LeaderboardPage /> }]);
    expect(await screen.findByTestId('leaderboard-pinned')).toHaveTextContent(
      'Вы скрыты из рейтинга',
    );
    expect(screen.getByRole('link', { name: 'Изменить в настройках' })).toHaveAttribute(
      'href',
      '/settings',
    );
  });

  it('строка «Я» в топе выделена', async () => {
    apiMock.get.mockResolvedValue(
      board({
        items: [{ rank: 1, nickname: 'Vasya', avatar_seed: 'a', xp: 900, is_me: true }],
        me: { rank: 1, xp: 900, hidden: false },
      }),
    );
    renderAt('/leaderboard', [{ path: '/leaderboard', element: <LeaderboardPage /> }]);
    expect(await screen.findByTestId('leaderboard-me')).toHaveTextContent('Vasya');
  });
});

describe('OnboardingPage', () => {
  const response: OnboardingResponse = {
    level: 'A2',
    placement_result: { correct: 6, total: 10, by_level: { A1: 4, A2: 2, B1: 0 } },
    recommended_topic: { id: 3, title: 'Еда', level: 'A2', progress_pct: 0 },
    user: { ...user, level: 'A2' },
  };

  it('«Пропустить» отправляет skipped = true и ведёт на главную', async () => {
    apiMock.post.mockResolvedValue({ ...response, placement_result: null });
    renderAt('/onboarding', [{ path: '/onboarding', element: <OnboardingPage /> }]);
    fireEvent.click(screen.getByTestId('onboarding-skip'));
    await waitFor(() =>
      expect(apiMock.post).toHaveBeenCalledWith('/me/onboarding', { skipped: true }),
    );
    await waitFor(() => expect(currentPath).toBe('/'));
  });

  it('цель → тест → дневная цель → результат с уровнем от сервера', async () => {
    apiMock.get.mockResolvedValue({
      test_id: 'pt_1',
      expires_at: '2026-12-13T12:10:00Z',
      questions: [
        { question_id: 301, prompt: 'She ___ to work.', options: ['go', 'goes'] },
        { question_id: 302, prompt: 'I ___ a student.', options: ['am', 'is'] },
      ],
    });
    apiMock.post.mockResolvedValue(response);
    renderAt('/onboarding', [{ path: '/onboarding', element: <OnboardingPage /> }]);

    expect(screen.getByTestId('main-action')).toBeDisabled();
    fireEvent.click(screen.getByTestId('option-work'));
    fireEvent.click(screen.getByTestId('main-action'));
    fireEvent.click(screen.getByTestId('option-test'));
    fireEvent.click(screen.getByTestId('main-action'));

    fireEvent.click(await screen.findByText('goes'));
    fireEvent.click(await screen.findByText('Не знаю'));

    expect(await screen.findByTestId('option-10')).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(screen.getByTestId('option-15'));
    fireEvent.click(screen.getByTestId('main-action'));

    expect(await screen.findByTestId('onboarding-result')).toHaveTextContent('Ваш уровень: A2');
    expect(screen.getByText('Верно 6 из 10')).toBeInTheDocument();
    expect(apiMock.post).toHaveBeenCalledWith('/me/onboarding', {
      skipped: false,
      goal: 'work',
      daily_goal_min: 15,
      placement: {
        test_id: 'pt_1',
        answers: [
          { question_id: 301, answer: 'goes' },
          { question_id: 302, answer: '' },
        ],
      },
    });
    expect(useApp.getState().user?.level).toBe('A2');
  });
});

describe('LearnPage: грамматика', () => {
  const lesson = (id: number, status: 'passed' | 'not_started') => ({
    id,
    slug: `l${id}`,
    title: `Lesson ${id}`,
    level: 'A1' as const,
    is_comparison: false,
    status,
    best_accuracy: null,
  });
  const section = (
    id: number,
    type: 'basics' | 'tenses',
    lessons: ReturnType<typeof lesson>[],
  ) => ({
    id,
    type,
    title: type,
    lessons_total: lessons.length,
    lessons_passed: lessons.filter((l) => l.status === 'passed').length,
    grammar_review_available: false,
    lessons,
  });

  it('раскрыт раздел с первым непройденным уроком, остальные раскрываются по нажатию', async () => {
    apiMock.get.mockResolvedValue({
      sections: [
        section(1, 'basics', [lesson(1, 'passed')]),
        section(2, 'tenses', [lesson(2, 'not_started')]),
      ],
    });
    renderAt('/learn?tab=grammar', [{ path: '/learn', element: <LearnPage /> }]);
    expect(await screen.findByTestId('lesson-l2')).toBeInTheDocument();
    expect(screen.queryByTestId('lesson-l1')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /basics/ }));
    expect(screen.getByTestId('lesson-l1')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /tenses/ }));
    expect(screen.queryByTestId('lesson-l2')).not.toBeInTheDocument();
  });
});

describe('TopicPage', () => {
  it('группирует слова по уровням в порядке темы', async () => {
    const word = (id: number, level: 'A1' | 'B2') => ({
      id,
      text_en: `w${id}`,
      ipa: '/w/',
      translations_ru: ['с'],
      part_of_speech: 'noun',
      level,
      audio_url: null,
      status: 'new' as const,
    });
    expect(
      groupByLevel([word(1, 'A1'), word(2, 'B2'), word(3, 'A1')]).map(([l, w]) => [l, w.length]),
    ).toEqual([
      ['A1', 2],
      ['B2', 1],
    ]);
    apiMock.get.mockResolvedValue({
      id: 7,
      slug: 'food',
      title: 'Еда',
      description: 'd',
      icon: 'i',
      level: 'A1',
      words_total: 2,
      words_learned: 0,
      progress_pct: 0,
      words_new: 2,
      words: [word(1, 'A1'), word(2, 'B2')],
    });
    renderAt('/topics/7', [{ path: '/topics/:id', element: <TopicPage /> }]);
    expect(await screen.findByTestId('level-A1')).toHaveTextContent('w1');
    expect(screen.getByTestId('level-B2')).toHaveTextContent('w2');
  });
});
