import { Inject, Injectable } from '@nestjs/common';
import type {
  AnswerRequest,
  AnswerResponse,
  Attempt,
  AttemptItem,
  AttemptKind,
  FinishResponse,
  IntroCard,
  ItemPayload,
  ItemType,
  StartSessionRequest,
} from '@english-bot/api-contract';
import { normalizeAnswer } from '@english-bot/api-contract';
import { and, asc, eq, inArray, lte, sql } from 'drizzle-orm';
import { AppError, Errors } from '../../common/app-error';
import {
  type AttemptItemRow,
  type AttemptRow,
  type UserRow,
  answers,
  attemptItems,
  exercises,
  grammarLessons,
  grammarSections,
  lessonAttempts,
  reviewLogs,
  suspiciousActivity,
  topics,
  userDailyStats,
  userGrammarProgress,
  userWords,
  users,
  words,
  xpLedger,
} from '../../db/schema';
import { checkAnswer } from '../../domain/answer-check';
import { type WordSrsState, createScheduler, rateAnswers, scheduleWord } from '../../domain/fsrs';
import {
  type GeneratedItem,
  type GrammarExercise,
  buildGrammarItems,
  buildRetryItem,
  buildReviewLesson,
  buildWordsLesson,
  introBlock,
  pickLessonExercises,
  pickMixedExercises,
} from '../../domain/lesson-builder';
import { applyLessonToStreak } from '../../domain/streak';
import { addDays, localDate, toIso } from '../../domain/time';
import { calculateLessonXp, isXpEligible } from '../../domain/xp';
import { DB, type Db, type DbTx } from '../../infra/database';
import { EventWriter } from '../events/event-writer';
import { LeaderboardService } from '../leaderboard/leaderboard.service';
import { SettingsService } from '../settings/settings.service';
import { LessonContent } from './lesson-content';

/** Незавершённый урок можно продолжить 24 часа (BE-10). */
export const ATTEMPT_TTL_MS = 24 * 60 * 60 * 1000;
export const REVIEW_LIMIT = 20;
export const GRAMMAR_ITEMS = 10;
export const GRAMMAR_PASS_ACCURACY = 0.7;
/** Время урока в дневной статистике ограничено 20 минутами (BE-12). */
export const MAX_LESSON_SECONDS = 1200;
/** Число быстрых ответов в попытке, после которого пишется suspicious_activity (BE-16). */
export const FAST_ANSWERS_THRESHOLD = 5;
/** Точность за 7 дней учитывается при ≥ 20 ответах (методист, п. d). */
export const ACCURACY_MIN_ANSWERS = 20;

const WORD_KINDS: readonly AttemptKind[] = ['words', 'review'];

@Injectable()
export class SessionsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly settings: SettingsService,
    private readonly events: EventWriter,
    private readonly leaderboard: LeaderboardService,
    private readonly content: LessonContent,
  ) {}

  // --- Старт ----------------------------------------------------------------------------------

  /** POST /sessions (BE-10). */
  async start(userId: number, req: StartSessionRequest, now = new Date()): Promise<Attempt> {
    const user = await this.user(userId);
    const generated = await this.generate(user, req, now);

    const attemptId = await this.db.transaction(async (tx) => {
      // Одна активная попытка: прежняя переводится в expired (уникальный частичный индекс страхует гонку).
      await tx
        .update(lessonAttempts)
        .set({ status: 'expired', updatedAt: now })
        .where(and(eq(lessonAttempts.userId, userId), eq(lessonAttempts.status, 'active')));
      const [attempt] = await tx
        .insert(lessonAttempts)
        .values({
          userId,
          kind: req.kind,
          topicId: req.kind === 'words' ? req.topic_id : null,
          lessonId: req.kind === 'grammar' ? req.lesson_id : null,
          sectionId: req.kind === 'grammar_review' ? req.section_id : null,
          startedAt: now,
          expiresAt: new Date(now.getTime() + ATTEMPT_TTL_MS),
        })
        .returning({ id: lessonAttempts.id });
      const id = (attempt as { id: number }).id;
      await tx
        .insert(attemptItems)
        .values(generated.map((item, position) => this.itemRow(id, position, item)));
      await this.events.write(tx, {
        userId,
        name: 'lesson_started',
        props: {
          attempt_id: id,
          kind: req.kind,
          topic_id: req.kind === 'words' ? req.topic_id : null,
          lesson_id: req.kind === 'grammar' ? req.lesson_id : null,
          section_id: req.kind === 'grammar_review' ? req.section_id : null,
          items: generated.length,
        },
        occurredAt: now,
      });
      return id;
    });
    return this.attemptDto(await this.attempt(attemptId));
  }

  private async generate(
    user: UserRow,
    req: StartSessionRequest,
    now: Date,
  ): Promise<GeneratedItem[]> {
    switch (req.kind) {
      case 'words': {
        const [topic] = await this.db
          .select({ id: topics.id })
          .from(topics)
          .where(and(eq(topics.id, req.topic_id), eq(topics.isPublished, true)));
        if (!topic) throw new AppError('TOPIC_NOT_FOUND', 'Тема не найдена');
        const fresh = await this.db.execute<{ id: number }>(sql`
          SELECT w.id FROM topic_words tw
          JOIN words w ON w.id = tw.word_id AND w.is_published
          WHERE tw.topic_id = ${req.topic_id}
            AND NOT EXISTS (SELECT 1 FROM user_words uw WHERE uw.user_id = ${user.id} AND uw.word_id = w.id)
          -- Тема охватывает несколько уровней (ADR-0011): сначала слова уровня пользователя,
          -- затем ниже (от близких к простым), затем выше; внутри уровня — порядок темы.
          ORDER BY CASE WHEN w.level <= ${user.level} THEN 0 ELSE 1 END,
                   CASE WHEN w.level <= ${user.level} THEN w.level END DESC,
                   w.level, tw.sort_order, w.id
          LIMIT ${req.count}`);
        if (fresh.rows.length === 0)
          throw new AppError('TOPIC_COMPLETED', 'Все слова темы уже изучаются');
        const list = await this.content.words(
          this.db,
          fresh.rows.map((r) => r.id),
        );
        return buildWordsLesson(list, await this.content.distractorPool());
      }
      case 'review': {
        const due = await this.db
          .select({ wordId: userWords.wordId, stability: userWords.stability })
          .from(userWords)
          .innerJoin(words, eq(words.id, userWords.wordId))
          .where(
            and(
              eq(userWords.userId, user.id),
              lte(userWords.dueAt, now),
              eq(words.isPublished, true),
            ),
          )
          .orderBy(asc(userWords.dueAt), asc(userWords.wordId))
          .limit(REVIEW_LIMIT);
        if (due.length === 0)
          throw new AppError('NOTHING_TO_REVIEW', 'Сейчас нет слов для повторения');
        const stability = new Map(due.map((d) => [d.wordId, d.stability]));
        const list = await this.content.words(
          this.db,
          due.map((d) => d.wordId),
        );
        return buildReviewLesson(
          list.map((w) => ({ ...w, stability: stability.get(w.id) ?? 0 })),
          await this.content.distractorPool(),
          await this.accuracy7d(user, now),
        );
      }
      case 'grammar': {
        const [lesson] = await this.db
          .select({ id: grammarLessons.id })
          .from(grammarLessons)
          .where(and(eq(grammarLessons.id, req.lesson_id), eq(grammarLessons.isPublished, true)));
        if (!lesson) throw new AppError('LESSON_NOT_FOUND', 'Урок не найден');
        const pool = await this.exercisePool([req.lesson_id]);
        const seen = await this.db.execute<{ exercise_id: number }>(sql`
          SELECT DISTINCT ai.exercise_id FROM attempt_items ai
          JOIN lesson_attempts a ON a.id = ai.attempt_id
          WHERE a.user_id = ${user.id} AND a.lesson_id = ${req.lesson_id} AND ai.exercise_id IS NOT NULL`);
        const seenIds = new Set(seen.rows.map((r) => r.exercise_id));
        return buildGrammarItems(pickLessonExercises(pool, GRAMMAR_ITEMS, undefined, seenIds));
      }
      case 'grammar_review': {
        const [section] = await this.db
          .select({ id: grammarSections.id })
          .from(grammarSections)
          .where(eq(grammarSections.id, req.section_id));
        if (!section) throw Errors.notFound('NOT_FOUND', 'Раздел не найден');
        const passed = await this.db
          .select({
            lessonId: userGrammarProgress.lessonId,
            best: userGrammarProgress.bestAccuracy,
          })
          .from(userGrammarProgress)
          .innerJoin(grammarLessons, eq(grammarLessons.id, userGrammarProgress.lessonId))
          .where(
            and(
              eq(userGrammarProgress.userId, user.id),
              eq(userGrammarProgress.status, 'passed'),
              eq(grammarLessons.sectionId, req.section_id),
              eq(grammarLessons.isPublished, true),
            ),
          );
        if (passed.length < 2) {
          throw new AppError(
            'GRAMMAR_REVIEW_UNAVAILABLE',
            'Смешанная практика откроется после 2 пройденных уроков раздела',
          );
        }
        const pool = await this.exercisePool(passed.map((p) => p.lessonId));
        const weakFirst = [...passed].sort((a, b) => a.best - b.best).map((p) => p.lessonId);
        return buildGrammarItems(pickMixedExercises(pool, GRAMMAR_ITEMS, undefined, weakFirst));
      }
    }
  }

  private async exercisePool(lessonIds: number[]): Promise<GrammarExercise[]> {
    const rows = await this.db
      .select()
      .from(exercises)
      .where(
        and(
          inArray(exercises.lessonId, lessonIds),
          eq(exercises.purpose, 'lesson'),
          eq(exercises.isPublished, true),
        ),
      );
    return rows.map((r) => ({
      id: r.id,
      lesson_id: r.lessonId as number,
      type: r.type as GrammarExercise['type'],
      prompt: r.prompt,
      options: r.options,
      answers: r.answers,
      explanation: r.explanation,
      rule_anchor: r.ruleAnchor,
    }));
  }

  /** Точность за 7 дней по дневной статистике; null при < 20 ответах (методист, п. d). */
  private async accuracy7d(user: UserRow, now: Date): Promise<number | null> {
    const today = localDate(now, user.timezone);
    const [row] = await this.db
      .select({
        correct: sql<number>`COALESCE(SUM(${userDailyStats.correct}), 0)::int`,
        total: sql<number>`COALESCE(SUM(${userDailyStats.total}), 0)::int`,
      })
      .from(userDailyStats)
      .where(
        and(
          eq(userDailyStats.userId, user.id),
          sql`${userDailyStats.date} BETWEEN ${addDays(today, -6)} AND ${today}`,
        ),
      );
    if (!row || row.total < ACCURACY_MIN_ANSWERS) return null;
    return row.correct / row.total;
  }

  private itemRow(
    attemptId: number,
    position: number,
    item: GeneratedItem,
    retryOf: number | null = null,
  ) {
    return {
      attemptId,
      position,
      type: item.type,
      wordId: item.wordId,
      exerciseId: item.exerciseId,
      payload: item.payload,
      correctAnswers: item.correctAnswers,
      explanation: item.explanation,
      ruleAnchor: item.ruleAnchor,
      isRetry: item.isRetry,
      block: item.block,
      retryOf,
    };
  }

  // --- Активная попытка ---------------------------------------------------------------------

  /** GET /sessions/active (BE-10). */
  async active(userId: number, now = new Date()): Promise<{ attempt: Attempt | null }> {
    const [row] = await this.db
      .select()
      .from(lessonAttempts)
      .where(and(eq(lessonAttempts.userId, userId), eq(lessonAttempts.status, 'active')));
    if (!row) return { attempt: null };
    if (row.expiresAt <= now) {
      await this.expire(row.id, now);
      return { attempt: null };
    }
    return { attempt: await this.attemptDto(row) };
  }

  private async expire(attemptId: number, now: Date): Promise<void> {
    await this.db
      .update(lessonAttempts)
      .set({ status: 'expired', updatedAt: now })
      .where(and(eq(lessonAttempts.id, attemptId), eq(lessonAttempts.status, 'active')));
  }

  private async attempt(id: number): Promise<AttemptRow> {
    const [row] = await this.db.select().from(lessonAttempts).where(eq(lessonAttempts.id, id));
    if (!row) throw new AppError('ATTEMPT_NOT_FOUND', 'Урок не найден');
    return row;
  }

  private async attemptDto(attempt: AttemptRow): Promise<Attempt> {
    const items = await this.db
      .select()
      .from(attemptItems)
      .where(eq(attemptItems.attemptId, attempt.id))
      .orderBy(asc(attemptItems.position));
    const given = await this.db.select().from(answers).where(eq(answers.attemptId, attempt.id));
    const answered = new Map(given.map((a) => [a.attemptItemId, a]));

    let introCards: IntroCard[] = [];
    if (attempt.kind === 'words') {
      const blockByWord = new Map<number, number>();
      for (const item of items) {
        if (item.wordId !== null && item.block !== null && !blockByWord.has(item.wordId))
          blockByWord.set(item.wordId, item.block);
      }
      const ids = [
        ...new Set(
          items.filter((i) => !i.isRetry && i.wordId !== null).map((i) => i.wordId as number),
        ),
      ];
      const order = ids.sort((a, b) => (blockByWord.get(a) ?? 0) - (blockByWord.get(b) ?? 0));
      const list = await this.content.words(this.db, order);
      introCards = list.map((w, index) => ({
        word_id: w.id,
        block: blockByWord.get(w.id) ?? introBlock(index),
        text_en: w.text_en,
        ipa: w.ipa,
        translations_ru: w.translations_ru,
        part_of_speech: w.part_of_speech,
        audio_url: w.audio_url,
        image_url: w.image_url,
        example: w.example,
      }));
    }

    return {
      attempt_id: attempt.id,
      kind: attempt.kind as AttemptKind,
      topic_id: attempt.topicId,
      lesson_id: attempt.lessonId,
      section_id: attempt.sectionId,
      status: attempt.status as Attempt['status'],
      started_at: toIso(attempt.startedAt),
      expires_at: toIso(attempt.expiresAt),
      intro_cards: introCards,
      items: items.filter((i) => !answered.has(i.id)).map(toItemDto),
      answered: items
        .filter((i) => answered.has(i.id))
        .map((i) => {
          const a = answered.get(i.id) as (typeof given)[number];
          return {
            item_id: i.id,
            block: i.block,
            is_correct: a.isCorrect,
            answer: a.answer,
            correct_answer: i.correctAnswers[0] ?? '',
          };
        }),
      progress: { answered: answered.size, total: items.length },
    };
  }

  // --- Ответ ----------------------------------------------------------------------------------

  /** POST /sessions/{id}/answers (BE-11). Идемпотентно по item_id. */
  async answer(
    userId: number,
    attemptId: number,
    req: AnswerRequest,
    now = new Date(),
  ): Promise<AnswerResponse> {
    const settings = await this.settings.get();
    const result = await this.db.transaction(async (tx) => {
      const attempt = await this.lockAttempt(tx, userId, attemptId);
      const [item] = await tx
        .select()
        .from(attemptItems)
        .where(and(eq(attemptItems.id, req.item_id), eq(attemptItems.attemptId, attemptId)));
      if (!item) throw Errors.notFound('NOT_FOUND', 'Задание не найдено в этом уроке');

      const [existing] = await tx.select().from(answers).where(eq(answers.attemptItemId, item.id));
      if (existing) return { replay: true as const, attempt, item, answer: existing };

      if (attempt.status === 'finished')
        throw new AppError('ATTEMPT_NOT_ACTIVE', 'Урок уже завершён');
      if (attempt.status === 'expired' || attempt.expiresAt <= now) {
        if (attempt.status === 'active')
          await tx
            .update(lessonAttempts)
            .set({ status: 'expired', updatedAt: now })
            .where(eq(lessonAttempts.id, attemptId));
        return { expired: true as const };
      }

      const normalizedKnown =
        item.type === 'fill_gap'
          ? await this.content.isKnownWord(normalizeAnswer(req.answer))
          : false;
      const check = checkAnswer(
        item.type as ItemType,
        req.answer,
        item.correctAnswers,
        () => normalizedKnown,
      );

      const [prev] = await tx
        .select({ at: sql<Date | null>`MAX(${answers.answeredAt})` })
        .from(answers)
        .where(eq(answers.attemptId, attemptId));
      const serverGapMs = prev?.at ? now.getTime() - new Date(prev.at).getTime() : null;
      const xpEligible = isXpEligible({
        isCorrect: check.isCorrect,
        timeMs: req.time_ms,
        serverGapMs,
        isRetry: item.isRetry,
        minAnswerMs: settings.xp_rules.min_answer_ms,
      });

      const [saved] = await tx
        .insert(answers)
        .values({
          attemptId,
          attemptItemId: item.id,
          answer: req.answer,
          isCorrect: check.isCorrect,
          withTypo: check.withTypo,
          timeMs: req.time_ms,
          xpEligible,
          answeredAt: now,
        })
        .returning();

      // Повтор слова после ошибки: не более одного на слово за попытку (US-02).
      if (
        !check.isCorrect &&
        WORD_KINDS.includes(attempt.kind as AttemptKind) &&
        !item.isRetry &&
        item.wordId !== null
      ) {
        const [already] = await tx
          .select({ id: attemptItems.id })
          .from(attemptItems)
          .where(
            and(
              eq(attemptItems.attemptId, attemptId),
              eq(attemptItems.wordId, item.wordId),
              eq(attemptItems.isRetry, true),
            ),
          );
        if (!already) {
          const [word] = await this.content.words(tx, [item.wordId]);
          if (word) {
            const retry = buildRetryItem(
              word,
              item.type as ItemType,
              await this.content.distractorPool(),
            );
            const [{ max } = { max: 0 }] = await tx
              .select({ max: sql<number>`MAX(${attemptItems.position})::int` })
              .from(attemptItems)
              .where(eq(attemptItems.attemptId, attemptId));
            await tx.insert(attemptItems).values(this.itemRow(attemptId, max + 1, retry, item.id));
          }
        }
      }

      await this.recordFastAnswers(
        tx,
        userId,
        attemptId,
        settings.xp_rules.min_answer_ms,
        req.time_ms,
      );
      await tx.update(users).set({ lastActiveAt: now }).where(eq(users.id, userId));
      await this.events.write(tx, {
        userId,
        name: 'answer_submitted',
        props: {
          attempt_id: attemptId,
          exercise_type: item.type,
          is_correct: check.isCorrect,
          with_typo: check.withTypo,
          time_ms: req.time_ms,
          is_retry: item.isRetry,
        },
        occurredAt: now,
      });
      return { replay: false as const, attempt, item, answer: saved as NonNullable<typeof saved> };
    });

    if ('expired' in result)
      throw new AppError('ATTEMPT_EXPIRED', 'Урок истёк: прошло больше 24 часов');
    return this.answerDto(result.attempt, result.item, result.answer);
  }

  private async lockAttempt(tx: DbTx, userId: number, attemptId: number): Promise<AttemptRow> {
    const [attempt] = await tx
      .select()
      .from(lessonAttempts)
      .where(eq(lessonAttempts.id, attemptId))
      .for('update');
    if (!attempt || attempt.userId !== userId)
      throw new AppError('ATTEMPT_NOT_FOUND', 'Урок не найден');
    return attempt;
  }

  /** ≥ 5 ответов быстрее min_answer_ms в одной попытке → suspicious_activity (BE-16), одна запись на попытку. */
  private async recordFastAnswers(
    tx: DbTx,
    userId: number,
    attemptId: number,
    minMs: number,
    timeMs: number,
  ) {
    if (timeMs >= minMs) return;
    const [row] = await tx
      .select({ n: sql<number>`COUNT(*)::int` })
      .from(answers)
      .where(and(eq(answers.attemptId, attemptId), sql`${answers.timeMs} < ${minMs}`));
    if ((row?.n ?? 0) !== FAST_ANSWERS_THRESHOLD) return;
    await tx.insert(suspiciousActivity).values({
      userId,
      type: 'fast_answers',
      details: { attempt_id: attemptId, fast_count: row?.n, min_answer_ms: minMs },
    });
  }

  private async answerDto(
    attempt: AttemptRow,
    item: AttemptItemRow,
    answer: { isCorrect: boolean; withTypo: boolean; xpEligible: boolean },
  ): Promise<AnswerResponse> {
    const [retry] = await this.db
      .select()
      .from(attemptItems)
      .where(eq(attemptItems.retryOf, item.id));
    const [counts] = await this.db
      .select({
        total: sql<number>`(SELECT COUNT(*)::int FROM attempt_items WHERE attempt_id = ${attempt.id})`,
        answered: sql<number>`(SELECT COUNT(*)::int FROM answers WHERE attempt_id = ${attempt.id})`,
      })
      .from(sql`(SELECT 1) AS one`);
    let ruleRef: AnswerResponse['rule_ref'] = null;
    if (!answer.isCorrect && item.exerciseId !== null && item.ruleAnchor) {
      const [ex] = await this.db
        .select({ lessonId: exercises.lessonId })
        .from(exercises)
        .where(eq(exercises.id, item.exerciseId));
      if (ex?.lessonId) ruleRef = { lesson_id: ex.lessonId, anchor: item.ruleAnchor };
    }
    return {
      item_id: item.id,
      is_correct: answer.isCorrect,
      with_typo: answer.withTypo,
      correct_answer: item.correctAnswers[0] ?? '',
      explanation: answer.isCorrect && !answer.withTypo ? null : item.explanation,
      rule_ref: ruleRef,
      xp_eligible: answer.xpEligible,
      retry_item: retry ? toItemDto(retry) : null,
      progress: { answered: counts?.answered ?? 0, total: counts?.total ?? 0 },
    };
  }

  // --- Завершение -----------------------------------------------------------------------------

  /** POST /sessions/{id}/finish (BE-12). Идемпотентно: XP начисляется один раз. */
  async finish(userId: number, attemptId: number, now = new Date()): Promise<FinishResponse> {
    const settings = await this.settings.get();
    const outcome = await this.db.transaction(async (tx) => {
      const attempt = await this.lockAttempt(tx, userId, attemptId);
      if (attempt.status === 'finished')
        return { response: attempt.result as FinishResponse, award: 0 };
      if (attempt.status === 'expired' || attempt.expiresAt <= now) {
        if (attempt.status === 'active')
          await tx
            .update(lessonAttempts)
            .set({ status: 'expired', updatedAt: now })
            .where(eq(lessonAttempts.id, attemptId));
        return { expired: true as const };
      }

      const items = await tx
        .select()
        .from(attemptItems)
        .where(eq(attemptItems.attemptId, attemptId))
        .orderBy(asc(attemptItems.position));
      const given = await tx.select().from(answers).where(eq(answers.attemptId, attemptId));
      const byItem = new Map(given.map((a) => [a.attemptItemId, a]));
      const remaining = items.filter((i) => !byItem.has(i.id)).length;
      if (remaining > 0) {
        throw new AppError('LESSON_INCOMPLETE', `Осталось заданий: ${remaining}`, { remaining });
      }

      // Пользователь блокируется на время подсчёта: дневной лимит XP и streak считаются последовательно.
      const [user] = (await tx.select().from(users).where(eq(users.id, userId)).for('update')) as [
        UserRow,
      ];
      const today = localDate(now, user.timezone);
      const kind = attempt.kind as AttemptKind;

      const main = items.filter((i) => !i.isRetry);
      const correct = main.filter((i) => byItem.get(i.id)?.isCorrect).length;
      const total = main.length;
      const accuracy = total > 0 ? Math.round((correct / total) * 10000) / 10000 : 0;
      const passed =
        kind === 'grammar' || kind === 'grammar_review' ? accuracy >= GRAMMAR_PASS_ACCURACY : true;

      // XP (BE-12, FR-P3): за ответы с xp_eligible + бонус, с дневным лимитом по дню пользователя.
      const eligible = main.filter((i) => byItem.get(i.id)?.xpEligible).length;
      const [day] = await tx
        .select({ xp: userDailyStats.xp, seconds: userDailyStats.studySeconds })
        .from(userDailyStats)
        .where(and(eq(userDailyStats.userId, userId), eq(userDailyStats.date, today)));
      const xp = calculateLessonXp(kind, eligible, day?.xp ?? 0, settings.xp_rules);
      if (xp.answersXp > 0)
        await tx
          .insert(xpLedger)
          .values({ userId, amount: xp.answersXp, reason: 'answers', attemptId, createdAt: now });
      if (xp.bonusXp > 0)
        await tx.insert(xpLedger).values({
          userId,
          amount: xp.bonusXp,
          reason: 'lesson_bonus',
          attemptId,
          createdAt: now,
        });
      if (xp.capped) {
        await tx.insert(suspiciousActivity).values({
          userId,
          type: 'xp_daily_cap',
          details: {
            attempt_id: attemptId,
            earned_today: day?.xp ?? 0,
            daily_cap: settings.xp_rules.daily_cap,
          },
        });
      }

      // FSRS (BE-09): одно обновление на слово за попытку по всем его ответам.
      let introduced: { id: number; text_en: string }[] = [];
      let learned: { id: number; text_en: string }[] = [];
      if (WORD_KINDS.includes(kind)) {
        ({ introduced, learned } = await this.updateWords(
          tx,
          userId,
          attemptId,
          kind,
          items,
          byItem,
          settings.fsrs,
          now,
          today,
        ));
      }

      if (kind === 'grammar' && attempt.lessonId !== null) {
        await tx
          .insert(userGrammarProgress)
          .values({
            userId,
            lessonId: attempt.lessonId,
            status: passed ? 'passed' : 'failed',
            bestAccuracy: accuracy,
            attempts: 1,
            passedAt: passed ? now : null,
          })
          .onConflictDoUpdate({
            target: [userGrammarProgress.userId, userGrammarProgress.lessonId],
            // passed не понижается до failed (BE-08).
            set: {
              status: sql`CASE WHEN ${userGrammarProgress.status} = 'passed' THEN 'passed' ELSE excluded.status END`,
              bestAccuracy: sql`GREATEST(${userGrammarProgress.bestAccuracy}, excluded.best_accuracy)`,
              attempts: sql`${userGrammarProgress.attempts} + 1`,
              passedAt: sql`COALESCE(${userGrammarProgress.passedAt}, excluded.passed_at)`,
              updatedAt: now,
            },
          });
      }

      // Streak (FR-P4): засчитывается любой завершённый урок, день — в поясе пользователя.
      const streak = applyLessonToStreak(
        { current: user.currentStreak, best: user.bestStreak, lastDate: user.lastStreakDate },
        today,
      );
      const lessonSeconds = Math.min(
        Math.max(0, Math.round((now.getTime() - attempt.startedAt.getTime()) / 1000)),
        MAX_LESSON_SECONDS,
      );
      const studySeconds = (day?.seconds ?? 0) + lessonSeconds;
      const goalSeconds = user.dailyGoalMin * 60;
      await tx
        .insert(userDailyStats)
        .values({
          userId,
          date: today,
          xp: xp.total,
          lessons: 1,
          wordsLearned: learned.length,
          studySeconds: lessonSeconds,
          correct,
          total,
          goalMet: lessonSeconds >= goalSeconds,
        })
        .onConflictDoUpdate({
          target: [userDailyStats.userId, userDailyStats.date],
          set: {
            xp: sql`${userDailyStats.xp} + ${xp.total}`,
            lessons: sql`${userDailyStats.lessons} + 1`,
            wordsLearned: sql`${userDailyStats.wordsLearned} + ${learned.length}`,
            studySeconds: sql`${userDailyStats.studySeconds} + ${lessonSeconds}`,
            correct: sql`${userDailyStats.correct} + ${correct}`,
            total: sql`${userDailyStats.total} + ${total}`,
            goalMet: sql`${userDailyStats.studySeconds} + ${lessonSeconds} >= ${goalSeconds}`,
          },
        });
      await tx
        .update(users)
        .set({
          xpTotal: sql`${users.xpTotal} + ${xp.total}`,
          currentStreak: streak.current,
          bestStreak: streak.best,
          lastStreakDate: streak.lastDate,
          lastActiveAt: now,
          updatedAt: now,
        })
        .where(eq(users.id, userId));

      const response: FinishResponse = {
        attempt_id: attemptId,
        kind,
        correct,
        total,
        accuracy,
        passed,
        xp_earned: xp.total,
        xp_capped: xp.capped,
        words_introduced: introduced,
        words_learned: learned,
        streak: { current: streak.current, best: streak.best, increased: streak.increased },
        daily_goal: {
          minutes_done: Math.floor(studySeconds / 60),
          minutes_target: user.dailyGoalMin,
          met: studySeconds >= goalSeconds,
        },
      };
      await tx
        .update(lessonAttempts)
        .set({
          status: 'finished',
          finishedAt: now,
          correct,
          total,
          xpEarned: xp.total,
          passed,
          result: response,
          updatedAt: now,
        })
        .where(eq(lessonAttempts.id, attemptId));

      await this.events.write(tx, {
        userId,
        name: 'lesson_completed',
        props: {
          attempt_id: attemptId,
          kind,
          correct,
          total,
          xp: xp.total,
          passed,
          duration_s: Math.round((now.getTime() - attempt.startedAt.getTime()) / 1000),
        },
        occurredAt: now,
      });
      if (streak.changed) {
        await this.events.write(tx, {
          userId,
          name: 'streak_updated',
          props: { current: streak.current, best: streak.best, reset: streak.reset },
          occurredAt: now,
        });
      }
      const visible = user.leaderboardVisible && !user.isBlocked && user.deletedAt === null;
      return { response, award: visible ? xp.total : 0 };
    });

    if ('expired' in outcome)
      throw new AppError('ATTEMPT_EXPIRED', 'Урок истёк: прошло больше 24 часов');
    // Рейтинг обновляется после коммита (BE-12); расхождения исправит ночная сверка.
    if (outcome.award > 0) await this.leaderboard.award(userId, outcome.award, now);
    return outcome.response;
  }

  private async updateWords(
    tx: DbTx,
    userId: number,
    attemptId: number,
    kind: AttemptKind,
    items: AttemptItemRow[],
    byItem: Map<number, { isCorrect: boolean; timeMs: number; withTypo: boolean }>,
    fsrsSettings: { request_retention: number; fast_ms: number; slow_ms: number },
    now: Date,
    today: string,
  ) {
    const perWord = new Map<number, { isCorrect: boolean; timeMs: number; withTypo: boolean }[]>();
    for (const item of items) {
      const a = byItem.get(item.id);
      if (item.wordId === null || !a) continue;
      const list = perWord.get(item.wordId) ?? [];
      list.push(a);
      perWord.set(item.wordId, list);
    }
    const ids = [...perWord.keys()];
    if (ids.length === 0) return { introduced: [], learned: [] };
    const existing = await tx
      .select()
      .from(userWords)
      .where(and(eq(userWords.userId, userId), inArray(userWords.wordId, ids)))
      .for('update');
    const prevById = new Map(existing.map((r) => [r.wordId, r]));
    const texts = await tx
      .select({ id: words.id, text: words.textEn })
      .from(words)
      .where(inArray(words.id, ids));
    const textById = new Map(texts.map((t) => [t.id, t.text]));
    const scheduler = createScheduler(fsrsSettings.request_retention);

    const introduced: { id: number; text_en: string }[] = [];
    const learned: { id: number; text_en: string }[] = [];
    for (const [wordId, list] of perWord) {
      const prevRow = prevById.get(wordId);
      const prev: WordSrsState | null = prevRow
        ? {
            status: prevRow.status as WordSrsState['status'],
            fsrsState: prevRow.fsrsState,
            stability: prevRow.stability,
            difficulty: prevRow.difficulty,
            reps: prevRow.reps,
            lapses: prevRow.lapses,
            learningSteps: prevRow.learningSteps,
            scheduledDays: prevRow.scheduledDays,
            dueAt: prevRow.dueAt,
            correctStreak: prevRow.correctStreak,
            lastCorrectDate: prevRow.lastCorrectDate,
            lastReviewedAt: prevRow.lastReviewedAt,
          }
        : null;
      const rating = rateAnswers(list, fsrsSettings, { maxGood: kind === 'words' });
      const { state, becameLearned, log } = scheduleWord(scheduler, prev, rating, now, today);
      const values = {
        status: state.status,
        fsrsState: state.fsrsState,
        stability: state.stability,
        difficulty: state.difficulty,
        reps: state.reps,
        lapses: state.lapses,
        learningSteps: state.learningSteps,
        scheduledDays: state.scheduledDays,
        dueAt: state.dueAt,
        correctStreak: state.correctStreak,
        lastCorrectDate: state.lastCorrectDate,
        lastReviewedAt: state.lastReviewedAt,
        updatedAt: now,
      };
      await tx
        .insert(userWords)
        .values({ userId, wordId, ...values })
        .onConflictDoUpdate({ target: [userWords.userId, userWords.wordId], set: values });
      await tx.insert(reviewLogs).values({
        userId,
        wordId,
        attemptId,
        rating: log.rating,
        stateBefore: log.stateBefore,
        elapsedDays: log.elapsedDays,
        scheduledDays: log.scheduledDays,
        reviewedAt: now,
      });
      const text = textById.get(wordId) ?? '';
      if (!prevRow) introduced.push({ id: wordId, text_en: text });
      if (becameLearned) learned.push({ id: wordId, text_en: text });
    }
    return { introduced, learned };
  }

  private async user(userId: number): Promise<UserRow> {
    const [row] = await this.db.select().from(users).where(eq(users.id, userId));
    if (!row) throw Errors.unauthorized();
    return row;
  }
}

export function toItemDto(item: AttemptItemRow): AttemptItem {
  return {
    item_id: item.id,
    position: item.position,
    type: item.type as ItemType,
    word_id: item.wordId,
    exercise_id: item.exerciseId,
    is_retry: item.isRetry,
    block: item.block,
    payload: item.payload as ItemPayload,
  };
}
