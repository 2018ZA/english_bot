import type {
  DailyGoalMinutes,
  Goal,
  Level,
  Role,
  Settings,
  User,
} from '@english-bot/api-contract';
import type { UserRow } from '../../db/schema';
import { displayStreak } from '../../domain/streak';
import { localDate } from '../../domain/time';

/** Профиль для API (BE-03, BE-05). Telegram ID не отдаётся никогда. */
export function toUserDto(
  row: UserRow,
  settings: Pick<Settings, 'features'>,
  now = new Date(),
): User {
  const streak = displayStreak(
    { current: row.currentStreak, best: row.bestStreak, lastDate: row.lastStreakDate },
    localDate(now, row.timezone),
  );
  return {
    id: row.id,
    nickname: row.nickname ?? '',
    avatar_seed: row.avatarSeed ?? '',
    role: row.role as Role,
    level: row.level as Level,
    goal: (row.goal as Goal | null) ?? null,
    daily_goal_min: row.dailyGoalMin as DailyGoalMinutes,
    timezone: row.timezone,
    reminder_time: row.reminderTime,
    reminders_enabled: row.remindersEnabled,
    leaderboard_visible: row.leaderboardVisible,
    onboarding_completed: row.onboardingCompletedAt !== null,
    xp_total: row.xpTotal,
    streak: { current: streak.current, best: row.bestStreak },
    features: settings.features,
  };
}
