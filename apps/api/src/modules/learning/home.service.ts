import { Inject, Injectable } from '@nestjs/common';
import type {
  AttemptKind,
  DailyGoalMinutes,
  HomeResponse,
  Level,
  ReviewDueResponse,
} from '@english-bot/api-contract';
import { LEVELS } from '@english-bot/api-contract';
import { and, asc, eq, lte, sql } from 'drizzle-orm';
import { Errors } from '../../common/app-error';
import { lessonAttempts, userDailyStats, userWords, users, words } from '../../db/schema';
import { buildDailyPlan, shouldSuggestLevelUp } from '../../domain/daily-plan';
import { displayStreak } from '../../domain/streak';
import { localDate, toIso } from '../../domain/time';
import { DB, type Db } from '../../infra/database';
import { ContentService } from '../content/content.service';

const REVIEW_LIST_LIMIT = 100;

/** Главный экран и список повторений (BE-13). */
@Injectable()
export class HomeService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly content: ContentService,
  ) {}

  private dueCondition(userId: number, now: Date) {
    return and(
      eq(userWords.userId, userId),
      lte(userWords.dueAt, now),
      eq(words.isPublished, true),
    );
  }

  async home(userId: number, now = new Date()): Promise<HomeResponse> {
    const [user] = await this.db.select().from(users).where(eq(users.id, userId));
    if (!user) throw Errors.unauthorized();
    const today = localDate(now, user.timezone);
    const level = user.level as Level;

    const [[day], [due], [active], recent, recommended, nextLesson, lessons] = await Promise.all([
      this.db
        .select({ seconds: userDailyStats.studySeconds })
        .from(userDailyStats)
        .where(and(eq(userDailyStats.userId, userId), eq(userDailyStats.date, today))),
      this.db
        .select({ n: sql<number>`COUNT(*)::int` })
        .from(userWords)
        .innerJoin(words, eq(words.id, userWords.wordId))
        .where(this.dueCondition(userId, now)),
      this.db
        .execute<{
          id: number;
          kind: AttemptKind;
          expires_at: Date;
          total: number;
          answered: number;
        }>(
          sql`
        SELECT a.id, a.kind, a.expires_at,
               (SELECT COUNT(*)::int FROM attempt_items i WHERE i.attempt_id = a.id) AS total,
               (SELECT COUNT(*)::int FROM answers x WHERE x.attempt_id = a.id) AS answered
        FROM lesson_attempts a
        WHERE a.user_id = ${userId} AND a.status = 'active' AND a.expires_at > ${now.toISOString()}::timestamptz`,
        )
        .then((r) => r.rows),
      this.db
        .select({ correct: lessonAttempts.correct, total: lessonAttempts.total })
        .from(lessonAttempts)
        .where(
          and(
            eq(lessonAttempts.userId, userId),
            eq(lessonAttempts.kind, 'words'),
            eq(lessonAttempts.status, 'finished'),
          ),
        )
        .orderBy(sql`${lessonAttempts.finishedAt} DESC`)
        .limit(3),
      this.content.recommendedTopic(this.db, userId, level),
      this.content.nextGrammarLesson(this.db, userId),
      this.content.lessonRows(this.db, userId),
    ]);

    const allPassed = lessons.length > 0 && lessons.every((l) => l.status === 'passed');
    const reviewSection = await this.content.grammarReviewDue(this.db, userId, allPassed);
    const reviewDue = due?.n ?? 0;
    const seconds = day?.seconds ?? 0;
    const streak = displayStreak(
      { current: user.currentStreak, best: user.bestStreak, lastDate: user.lastStreakDate },
      today,
    );
    const levelUp =
      level !== LEVELS[LEVELS.length - 1] &&
      shouldSuggestLevelUp(recent.map((r) => (r.total ? (r.correct ?? 0) / r.total : 0)));

    return {
      nickname: user.nickname ?? '',
      avatar_seed: user.avatarSeed ?? '',
      daily_goal: {
        minutes_done: Math.floor(seconds / 60),
        minutes_target: user.dailyGoalMin,
        met: seconds >= user.dailyGoalMin * 60,
      },
      streak: { current: streak.current, best: user.bestStreak, at_risk: streak.atRisk },
      review_due_count: reviewDue,
      active_session: active
        ? {
            attempt_id: active.id,
            kind: active.kind,
            answered: active.answered,
            total: active.total,
            expires_at: toIso(new Date(active.expires_at)),
          }
        : null,
      recommended_topic: recommended,
      level_up_suggestion: levelUp,
      next_level: levelUp ? (LEVELS[LEVELS.indexOf(level) + 1] ?? null) : null,
      next_grammar_lesson: nextLesson,
      daily_plan: buildDailyPlan({
        dailyGoalMin: user.dailyGoalMin as DailyGoalMinutes,
        reviewDue,
        recommendedTopicId: recommended?.id ?? null,
        nextGrammarLessonId: nextLesson?.id ?? null,
        grammarReviewSectionId: reviewSection,
      }),
    };
  }

  async reviewDue(userId: number, now = new Date()): Promise<ReviewDueResponse> {
    const [count] = await this.db
      .select({ n: sql<number>`COUNT(*)::int` })
      .from(userWords)
      .innerJoin(words, eq(words.id, userWords.wordId))
      .where(this.dueCondition(userId, now));
    const items = await this.db
      .select({
        id: words.id,
        text_en: words.textEn,
        translations_ru: words.translationsRu,
        due_at: userWords.dueAt,
      })
      .from(userWords)
      .innerJoin(words, eq(words.id, userWords.wordId))
      .where(this.dueCondition(userId, now))
      .orderBy(asc(userWords.dueAt), asc(words.id))
      .limit(REVIEW_LIST_LIMIT);
    return { count: count?.n ?? 0, items: items.map((i) => ({ ...i, due_at: toIso(i.due_at) })) };
  }
}
