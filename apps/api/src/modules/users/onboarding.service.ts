import { Inject, Injectable } from '@nestjs/common';
import type {
  Level,
  OnboardingRequest,
  OnboardingResponse,
  PlacementTestResponse,
} from '@english-bot/api-contract';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { createHmac } from 'node:crypto';
import { AppError, Errors } from '../../common/app-error';
import { APP_CONFIG, type AppConfig } from '../../config/config';
import { exercises, users } from '../../db/schema';
import { checkAnswer } from '../../domain/answer-check';
import { safeEqualHex } from '../../domain/init-data';
import {
  type PlacementLevel,
  determineLevel,
  pickPlacementQuestions,
} from '../../domain/placement';
import { shuffle } from '../../domain/rng';
import { toIso } from '../../domain/time';
import { DB, type Db } from '../../infra/database';
import { ContentService } from '../content/content.service';
import { EventWriter } from '../events/event-writer';
import { SettingsService } from '../settings/settings.service';
import { toUserDto } from './user.mapper';

export const PLACEMENT_TTL_S = 3600;

interface PlacementClaims {
  u: number;
  q: number[];
  exp: number;
}

/** Онбординг и стартовый тест (BE-06). */
@Injectable()
export class OnboardingService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly settings: SettingsService,
    private readonly events: EventWriter,
    private readonly content: ContentService,
  ) {}

  /** 10 вопросов (4 A1, 3 A2, 3 B1) без правильных ответов; test_id подписан и живёт 1 час. */
  async placementTest(userId: number, now = new Date()): Promise<PlacementTestResponse> {
    const pool = await this.db
      .select({
        id: exercises.id,
        level: exercises.level,
        prompt: exercises.prompt,
        options: exercises.options,
      })
      .from(exercises)
      .where(
        and(
          eq(exercises.purpose, 'placement'),
          eq(exercises.isPublished, true),
          inArray(exercises.level, ['A1', 'A2', 'B1']),
        ),
      );
    const picked = pickPlacementQuestions(
      pool.map((q) => ({ ...q, level: q.level as PlacementLevel })),
    );
    const exp = Math.floor(now.getTime() / 1000) + PLACEMENT_TTL_S;
    return {
      test_id: this.sign({ u: userId, q: picked.map((q) => q.id), exp }),
      expires_at: toIso(new Date(exp * 1000)),
      questions: picked.map((q) => ({
        question_id: q.id,
        prompt: q.prompt,
        options: shuffle(q.options),
      })),
    };
  }

  async complete(
    userId: number,
    body: OnboardingRequest,
    now = new Date(),
  ): Promise<OnboardingResponse> {
    const [user] = await this.db.select().from(users).where(eq(users.id, userId));
    if (!user) throw Errors.unauthorized();
    if (user.onboardingCompletedAt) {
      throw new AppError(
        'ONBOARDING_ALREADY_COMPLETED',
        'Онбординг уже пройден, уровень меняется в настройках',
      );
    }

    let level: Level = 'A1';
    let placementResult: OnboardingResponse['placement_result'] = null;
    const update: Partial<typeof users.$inferInsert> = {
      onboardingCompletedAt: now,
      updatedAt: now,
    };
    if (body.skipped) {
      Object.assign(update, { level: 'A1', dailyGoalMin: 10, goal: null });
    } else {
      if (body.placement && body.level) {
        throw Errors.validation(
          [{ field: 'level', issue: 'Укажите либо level, либо placement' }],
          422,
        );
      }
      if (body.placement) {
        placementResult = await this.scorePlacement(userId, body.placement, now);
        level = determineLevel(placementResult.by_level);
      } else if (body.level) {
        level = body.level;
      } else {
        throw Errors.validation(
          [{ field: 'level', issue: 'Нужен level или результаты теста placement' }],
          422,
        );
      }
      Object.assign(update, { level, goal: body.goal, dailyGoalMin: body.daily_goal_min });
    }

    const updated = await this.db.transaction(async (tx) => {
      // Условие в WHERE защищает от двойного завершения параллельными запросами.
      const [row] = await tx
        .update(users)
        .set(update)
        .where(and(eq(users.id, userId), isNull(users.onboardingCompletedAt)))
        .returning();
      if (!row) throw new AppError('ONBOARDING_ALREADY_COMPLETED', 'Онбординг уже пройден');
      await this.events.write(tx, {
        userId,
        name: 'onboarding_completed',
        props: {
          level: row.level,
          goal: row.goal,
          skipped: body.skipped,
          placement: placementResult !== null,
        },
        occurredAt: now,
      });
      if (row.level !== user.level) {
        await this.events.write(tx, {
          userId,
          name: 'level_changed',
          props: {
            from: user.level,
            to: row.level,
            reason: placementResult ? 'placement' : 'onboarding',
          },
          occurredAt: now,
        });
      }
      return row;
    });

    return {
      level: updated.level as Level,
      placement_result: placementResult,
      recommended_topic: await this.content.recommendedTopic(
        this.db,
        userId,
        updated.level as Level,
      ),
      user: toUserDto(updated, await this.settings.get(), now),
    };
  }

  private async scorePlacement(
    userId: number,
    placement: NonNullable<Extract<OnboardingRequest, { skipped: false }>['placement']>,
    now: Date,
  ): Promise<NonNullable<OnboardingResponse['placement_result']>> {
    const claims = this.verify(placement.test_id);
    if (claims.u !== userId)
      throw Errors.validation(
        [{ field: 'placement.test_id', issue: 'Тест выдан другому пользователю' }],
        422,
      );
    if (claims.exp * 1000 < now.getTime())
      throw new AppError('PLACEMENT_TEST_EXPIRED', 'Время теста истекло, пройдите его заново');

    const allowed = new Set(claims.q);
    const answers = new Map<number, string>();
    for (const a of placement.answers) {
      if (!allowed.has(a.question_id)) {
        throw Errors.validation(
          [{ field: 'placement.answers', issue: `Вопрос ${a.question_id} не из этого теста` }],
          422,
        );
      }
      answers.set(a.question_id, a.answer);
    }
    const questions = await this.db
      .select({
        id: exercises.id,
        level: exercises.level,
        type: exercises.type,
        answers: exercises.answers,
      })
      .from(exercises)
      .where(inArray(exercises.id, claims.q));
    const byLevel = { A1: 0, A2: 0, B1: 0 };
    for (const q of questions) {
      const given = answers.get(q.id);
      // Пустой ответ — «Не знаю»: засчитывается как неверный.
      if (!given) continue;
      if (checkAnswer('choose_form', given, q.answers).isCorrect)
        byLevel[q.level as PlacementLevel] += 1;
    }
    return {
      correct: byLevel.A1 + byLevel.A2 + byLevel.B1,
      total: claims.q.length,
      by_level: byLevel,
    };
  }

  private sign(claims: PlacementClaims): string {
    const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
    return `pt_${payload}.${this.mac(payload)}`;
  }

  private verify(testId: string): PlacementClaims {
    const match = /^pt_([A-Za-z0-9_-]+)\.([0-9a-f]{64})$/.exec(testId);
    if (!match || !safeEqualHex(match[2] as string, this.mac(match[1] as string))) {
      throw Errors.validation(
        [{ field: 'placement.test_id', issue: 'Неверный идентификатор теста' }],
        422,
      );
    }
    return JSON.parse(
      Buffer.from(match[1] as string, 'base64url').toString('utf8'),
    ) as PlacementClaims;
  }

  private mac(payload: string): string {
    return createHmac('sha256', this.config.JWT_SECRET)
      .update(`placement:${payload}`)
      .digest('hex');
  }
}
