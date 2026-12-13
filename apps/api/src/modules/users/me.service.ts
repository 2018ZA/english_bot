import { Inject, Injectable } from '@nestjs/common';
import type { PatchMeRequest, StatsResponse, User } from '@english-bot/api-contract';
import { and, eq, ne, sql } from 'drizzle-orm';
import { createHmac } from 'node:crypto';
import { AppError } from '../../common/app-error';
import { APP_CONFIG, type AppConfig } from '../../config/config';
import { events, lessonAttempts, type UserRow, userLifecycleEvents, users } from '../../db/schema';
import { checkNickname } from '../../domain/nickname';
import { addDays, dateRange, localDate } from '../../domain/time';
import { DB, type Db } from '../../infra/database';
import { EventWriter } from '../events/event-writer';
import { ContentService } from '../content/content.service';
import { LeaderboardService } from '../leaderboard/leaderboard.service';
import { SettingsService } from '../settings/settings.service';
import { toUserDto } from './user.mapper';

const STATS_RANGE_DAYS = { '7d': 7, '30d': 30, '90d': 90 } as const;
const CALENDAR_DAYS = 90;

export function isUniqueViolation(error: unknown, constraint?: string): boolean {
  const e = error as {
    code?: string;
    constraint?: string;
    cause?: { code?: string; constraint?: string };
  };
  const pg = e?.code ? e : e?.cause;
  return pg?.code === '23505' && (!constraint || pg.constraint === constraint);
}

@Injectable()
export class MeService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly settings: SettingsService,
    private readonly events: EventWriter,
    private readonly leaderboard: LeaderboardService,
    private readonly content: ContentService,
  ) {}

  async row(userId: number): Promise<UserRow> {
    const [row] = await this.db.select().from(users).where(eq(users.id, userId));
    if (!row) throw new AppError('UNAUTHORIZED', 'Пользователь не найден');
    return row;
  }

  async get(userId: number): Promise<User> {
    return toUserDto(await this.row(userId), await this.settings.get());
  }

  /** PATCH /me (BE-05): формат → фильтр лексики → уникальность псевдонима. */
  async patch(userId: number, patch: PatchMeRequest): Promise<User> {
    if (patch.nickname !== undefined) {
      const check = checkNickname(patch.nickname);
      if (check === 'invalid') {
        throw new AppError(
          'NICKNAME_INVALID',
          'Псевдоним: 3–20 символов, буквы, цифры, пробел, «-» и «_»',
        );
      }
      if (check === 'profanity')
        throw new AppError('NICKNAME_PROFANITY', 'Выберите другой псевдоним');
    }
    const before = await this.row(userId);
    const updated = await this.db.transaction(async (tx) => {
      if (patch.nickname !== undefined) {
        const [taken] = await tx
          .select({ id: users.id })
          .from(users)
          .where(
            and(sql`lower(${users.nickname}) = lower(${patch.nickname})`, ne(users.id, userId)),
          )
          .limit(1);
        if (taken) throw new AppError('NICKNAME_TAKEN', 'Такой псевдоним уже занят');
      }
      let row: UserRow | undefined;
      try {
        [row] = await tx
          .update(users)
          .set({
            nickname: patch.nickname,
            level: patch.level,
            goal: patch.goal,
            dailyGoalMin: patch.daily_goal_min,
            timezone: patch.timezone,
            reminderTime: patch.reminder_time,
            remindersEnabled: patch.reminders_enabled,
            leaderboardVisible: patch.leaderboard_visible,
            updatedAt: new Date(),
          })
          .where(eq(users.id, userId))
          .returning();
      } catch (error) {
        if (isUniqueViolation(error))
          throw new AppError('NICKNAME_TAKEN', 'Такой псевдоним уже занят');
        throw error;
      }
      if (patch.level && patch.level !== before.level) {
        await this.events.write(tx, {
          userId,
          name: 'level_changed',
          props: { from: before.level, to: patch.level, reason: 'manual' },
        });
      }
      return row as UserRow;
    });

    // Рейтинг обновляется сразу, не дожидаясь фоновой пересборки (BE-15: ≤ 60 с).
    if (patch.leaderboard_visible === false && before.leaderboardVisible)
      await this.leaderboard.remove(userId);
    else if (patch.leaderboard_visible === true && !before.leaderboardVisible)
      await this.leaderboard.restore(userId);
    else if (patch.nickname !== undefined && patch.nickname !== before.nickname)
      await this.leaderboard.invalidateTop();

    return toUserDto(updated, await this.settings.get());
  }

  /** DELETE /me (BE-17): обезличивание с сохранением агрегатов по внутреннему ID. */
  async delete(userId: number, confirm: boolean | undefined, now = new Date()): Promise<void> {
    if (confirm !== true) {
      throw new AppError(
        'CONFIRMATION_REQUIRED',
        'Подтвердите удаление аккаунта: {"confirm": true}',
      );
    }
    const settings = await this.settings.get();
    await this.db.transaction(async (tx) => {
      await tx
        .update(users)
        .set({
          telegramId: null,
          nickname: null,
          avatarSeed: null,
          remindersEnabled: false,
          leaderboardVisible: false,
          lifecycleState: 'deleted',
          deletedAt: now,
          updatedAt: now,
        })
        .where(eq(users.id, userId));
      await tx
        .update(lessonAttempts)
        .set({ status: 'expired', updatedAt: now })
        .where(and(eq(lessonAttempts.userId, userId), eq(lessonAttempts.status, 'active')));
      // События обезличиваются (AN-01): user_id → NULL; account_deleted хранит хэш внутреннего ID.
      await tx.update(events).set({ userId: null }).where(eq(events.userId, userId));
      await this.events.write(tx, {
        userId: null,
        name: 'account_deleted',
        props: {
          user_hash: createHmac('sha256', this.config.JWT_SECRET)
            .update(String(userId))
            .digest('hex')
            .slice(0, 32),
        },
        occurredAt: now,
      });
      await tx
        .insert(userLifecycleEvents)
        .values({ userId, type: 'deleted', date: localDate(now, settings.report_timezone) })
        .onConflictDoNothing();
    });
    await this.leaderboard.remove(userId, now);
  }

  /** GET /me/stats (BE-14): читается из основной БД, актуально сразу после finish. */
  async stats(
    userId: number,
    range: keyof typeof STATS_RANGE_DAYS,
    now = new Date(),
  ): Promise<StatsResponse> {
    const user = await this.row(userId);
    const today = localDate(now, user.timezone);
    const from90 = addDays(today, -(CALENDAR_DAYS - 1));
    const daily = await this.db.execute<{
      date: string;
      xp: number;
      lessons: number;
      correct: number;
      total: number;
    }>(sql`
      SELECT date::text AS date, xp, lessons, correct, total FROM user_daily_stats
      WHERE user_id = ${userId} AND date BETWEEN ${from90} AND ${today}`);
    const byDate = new Map(daily.rows.map((r) => [r.date, r]));
    const accuracy = (days: number): number | null => {
      let correct = 0;
      let total = 0;
      for (const d of dateRange(addDays(today, -(days - 1)), today)) {
        correct += byDate.get(d)?.correct ?? 0;
        total += byDate.get(d)?.total ?? 0;
      }
      return total > 0 ? Math.round((correct / total) * 10000) / 10000 : null;
    };
    const rangeDays = STATS_RANGE_DAYS[range];

    const counts = await this.db.execute<{ words_learned: number; grammar_passed: number }>(sql`
      SELECT
        (SELECT COUNT(*)::int FROM user_words WHERE user_id = ${userId} AND status = 'learned') AS words_learned,
        (SELECT COUNT(*)::int FROM user_grammar_progress WHERE user_id = ${userId} AND status = 'passed') AS grammar_passed`);
    const sections = await this.content.sections(userId);
    const dto = toUserDto(user, await this.settings.get(), now);

    return {
      range,
      level: dto.level,
      xp_total: user.xpTotal,
      streak: dto.streak,
      words_learned: counts.rows[0]?.words_learned ?? 0,
      grammar_lessons_passed: counts.rows[0]?.grammar_passed ?? 0,
      leaderboard_rank: {
        week: user.leaderboardVisible ? await this.leaderboard.weekRank(userId, now) : null,
      },
      accuracy: { d7: accuracy(7), d30: accuracy(30) },
      xp_by_day: dateRange(addDays(today, -(rangeDays - 1)), today).map((date) => ({
        date,
        xp: byDate.get(date)?.xp ?? 0,
      })),
      activity_calendar: dateRange(from90, today).map((date) => ({
        date,
        lessons: byDate.get(date)?.lessons ?? 0,
        xp: byDate.get(date)?.xp ?? 0,
      })),
      progress: {
        topics: await this.content.startedTopics(userId),
        grammar: sections.sections.map((s) => ({
          section: s.type,
          lessons_passed: s.lessons_passed,
          lessons_total: s.lessons_total,
          progress_pct:
            s.lessons_total > 0 ? Math.floor((s.lessons_passed / s.lessons_total) * 100) : 0,
        })),
      },
    };
  }
}
