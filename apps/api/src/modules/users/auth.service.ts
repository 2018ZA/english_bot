import { Inject, Injectable } from '@nestjs/common';
import type { AuthRequest, AuthResponse, Role } from '@english-bot/api-contract';
import { and, eq, isNull } from 'drizzle-orm';
import { AppError } from '../../common/app-error';
import { RateLimiter } from '../../common/rate-limit';
import { APP_CONFIG, type AppConfig } from '../../config/config';
import {
  appSessions,
  referralEvents,
  referralLinks,
  type UserRow,
  userLifecycleEvents,
  users,
} from '../../db/schema';
import { type LinkState, decideAttribution, parseReferralCode } from '../../domain/attribution';
import { type VerifiedInitData, verifyInitData } from '../../domain/init-data';
import { generateAvatarSeed, generateNickname } from '../../domain/nickname';
import { localDate, toIso } from '../../domain/time';
import { DB, type Db, type DbTx } from '../../infra/database';
import { REDIS, type Redis } from '../../infra/redis';
import { TokenService, TOKEN_TTL_S } from '../auth/token.service';
import { EventWriter, type ServerEvent } from '../events/event-writer';
import { SettingsService } from '../settings/settings.service';
import { toUserDto } from './user.mapper';

const NICKNAME_ATTEMPTS = 5;
const LINK_CACHE_TTL_S = 60;
const MAX_START_PARAM = 64;

@Injectable()
export class AuthService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly tokens: TokenService,
    private readonly settings: SettingsService,
    private readonly events: EventWriter,
    private readonly limiter: RateLimiter,
  ) {}

  /** Проверка initData (BE-03); в режиме разработки допускается подпись тестовым ключом. */
  verify(initData: string, now = new Date()): VerifiedInitData {
    let result = verifyInitData(initData, this.config.BOT_TOKEN, now);
    if (
      !result.ok &&
      result.reason === 'invalid' &&
      this.config.AUTH_DEV_MODE &&
      this.config.DEV_BOT_TOKEN
    ) {
      result = verifyInitData(initData, this.config.DEV_BOT_TOKEN, now);
    }
    if (!result.ok) {
      throw result.reason === 'expired'
        ? new AppError('INIT_DATA_EXPIRED', 'Данные входа устарели, откройте приложение заново')
        : new AppError('INIT_DATA_INVALID', 'Неверная подпись данных входа');
    }
    return result.data;
  }

  /** POST /auth (BE-03, BE-04). */
  async login(initData: string, body: AuthRequest, now = new Date()): Promise<AuthResponse> {
    const tg = this.verify(initData, now);
    await this.limiter.consume('auth', this.limiter.telegramKey(tg.telegramId), null);
    const link = await this.findLink(parseReferralCode(tg.startParam));
    const settings = await this.settings.get();

    const { user, isNew } = await this.db.transaction(async (tx) => {
      const { user: found, isNew: created } = await this.upsertUser(tx, tg.telegramId, now);
      if (found.isBlocked) throw new AppError('USER_BLOCKED', 'Аккаунт заблокирован');

      const decision = decideAttribution(created, link, now);
      const evts: ServerEvent[] = [];
      let user = found;
      if (decision.assign) {
        [user] = (await tx
          .update(users)
          .set({
            acquisitionSource: decision.assign.source,
            referralLinkId: decision.assign.referralLinkId,
          })
          .where(eq(users.id, found.id))
          .returning()) as [UserRow];
      }
      if (link && decision.recordOpen) {
        await tx
          .insert(referralEvents)
          .values({ linkId: link.id, userId: user.id, type: 'open', isNewUser: created });
        evts.push({
          userId: user.id,
          name: 'referral_open',
          props: { link_id: link.id, is_new: created },
        });
      }
      if (link && decision.recordSignup) {
        await tx
          .insert(referralEvents)
          .values({ linkId: link.id, userId: user.id, type: 'signup', isNewUser: true });
        evts.push({ userId: user.id, name: 'referral_signup', props: { link_id: link.id } });
      }

      // Роль admin выставляется по ADMIN_TELEGRAM_IDS при каждом входе и снимается при исключении.
      const isEnvAdmin = this.config.ADMIN_TELEGRAM_IDS.includes(String(tg.telegramId));
      const role: Role = isEnvAdmin
        ? 'admin'
        : user.role === 'admin'
          ? 'user'
          : (user.role as Role);
      if (role !== user.role) {
        [user] = (await tx
          .update(users)
          .set({ role })
          .where(eq(users.id, user.id))
          .returning()) as [UserRow];
      }

      await tx
        .insert(appSessions)
        .values({
          appSessionId: body.app_session_id,
          userId: user.id,
          platform: body.platform ?? 'unknown',
          startedAt: now,
          lastEventAt: now,
        })
        .onConflictDoNothing();

      if (created) {
        evts.unshift({
          userId: user.id,
          name: 'user_registered',
          appSessionId: body.app_session_id,
        });
        await tx
          .insert(userLifecycleEvents)
          .values({
            userId: user.id,
            type: 'registered',
            date: localDate(now, settings.report_timezone),
          })
          .onConflictDoNothing();
      }
      evts.push({
        userId: user.id,
        name: 'app_open',
        appSessionId: body.app_session_id,
        props: {
          platform: body.platform ?? 'unknown',
          start_param: tg.startParam ? tg.startParam.slice(0, MAX_START_PARAM) : null,
          is_new: created,
        },
      });
      await this.events.write(
        tx,
        ...evts.map((e) => ({
          ...e,
          appSessionId: e.appSessionId ?? body.app_session_id,
          occurredAt: now,
        })),
      );
      return { user, isNew: created };
    });

    const { token, expiresAt } = this.tokens.issue({ sub: user.id, role: user.role as Role }, now);
    return {
      access_token: token,
      expires_in: TOKEN_TTL_S,
      expires_at: toIso(expiresAt),
      user: toUserDto(user, settings, now),
      is_new: isNew,
      onboarding_required: user.onboardingCompletedAt === null,
    };
  }

  /**
   * Поиск или создание пользователя. Гонка двух первых входов: второй INSERT получает конфликт
   * по telegram_id и перечитывает строку. Конфликт по псевдониму — новая попытка (до 5).
   */
  private async upsertUser(
    tx: DbTx,
    telegramId: number,
    now: Date,
  ): Promise<{ user: UserRow; isNew: boolean }> {
    const existing = await this.findByTelegramId(tx, telegramId);
    if (existing) return { user: existing, isNew: false };
    for (let attempt = 0; attempt < NICKNAME_ATTEMPTS; attempt++) {
      const [created] = await tx
        .insert(users)
        .values({
          telegramId,
          nickname: generateNickname(),
          avatarSeed: generateAvatarSeed(),
          firstSeenAt: now,
        })
        .onConflictDoNothing()
        .returning();
      if (created) return { user: created, isNew: true };
      const raced = await this.findByTelegramId(tx, telegramId);
      if (raced) return { user: raced, isNew: false };
    }
    throw new Error('Не удалось подобрать свободный псевдоним');
  }

  private async findByTelegramId(tx: DbTx, telegramId: number): Promise<UserRow | undefined> {
    const [row] = await tx
      .select()
      .from(users)
      .where(and(eq(users.telegramId, telegramId), isNull(users.deletedAt)))
      .limit(1);
    return row;
  }

  /** Ссылка по коду с кешем в Redis на 60 с (BE-04). */
  private async findLink(code: string | null): Promise<LinkState | null> {
    if (!code) return null;
    const key = `reflink:${code}`;
    const cached = await this.redis.get(key);
    if (cached) {
      const parsed = JSON.parse(cached) as {
        id: number;
        status: LinkState['status'];
        expiresAt: string | null;
      } | null;
      return parsed
        ? { ...parsed, expiresAt: parsed.expiresAt ? new Date(parsed.expiresAt) : null }
        : null;
    }
    const [row] = await this.db
      .select({
        id: referralLinks.id,
        status: referralLinks.status,
        expiresAt: referralLinks.expiresAt,
      })
      .from(referralLinks)
      .where(eq(referralLinks.code, code))
      .limit(1);
    const link = row
      ? { id: row.id, status: row.status as LinkState['status'], expiresAt: row.expiresAt }
      : null;
    await this.redis.set(key, JSON.stringify(link), 'EX', LINK_CACHE_TTL_S);
    return link;
  }

  static invalidateLinkCache(redis: Redis, code: string): Promise<number> {
    return redis.del(`reflink:${code}`);
  }
}
