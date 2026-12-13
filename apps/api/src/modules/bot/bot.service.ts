import { Inject, Injectable } from '@nestjs/common';
import { and, eq, isNull } from 'drizzle-orm';
import { Bot, type Context } from 'grammy';
import type { Update } from 'grammy/types';

type UserFromGetMe = NonNullable<NonNullable<ConstructorParameters<typeof Bot>[1]>['botInfo']>;
import { APP_CONFIG, type AppConfig } from '../../config/config';
import { userLifecycleEvents, users } from '../../db/schema';
import { localDate } from '../../domain/time';
import { DB, type Db } from '../../infra/database';
import { LOGGER, type Logger } from '../../infra/logger';
import { REDIS, type Redis } from '../../infra/redis';
import { EventWriter } from '../events/event-writer';
import { SettingsService } from '../settings/settings.service';
import { BOT_TEXTS_RU } from './texts';

const DEDUPE_TTL_S = 24 * 60 * 60;

/**
 * Бот на grammY (BOT-01): /start с кнопкой Mini App и отслеживание блокировки (my_chat_member).
 * Пользователь по /start не создаётся; Telegram ID используется только для поиска и не логируется.
 */
@Injectable()
export class BotService {
  readonly bot: Bot;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(DB) private readonly db: Db,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(LOGGER) private readonly logger: Logger,
    private readonly events: EventWriter,
    private readonly settings: SettingsService,
  ) {
    // botInfo задаётся из конфигурации, чтобы не вызывать getMe при старте.
    const botInfo: UserFromGetMe = {
      id: Number(config.BOT_TOKEN.split(':')[0]),
      is_bot: true,
      first_name: config.BOT_USERNAME,
      username: config.BOT_USERNAME,
      can_join_groups: false,
      can_read_all_group_messages: false,
      supports_inline_queries: false,
      can_connect_to_business: false,
      has_main_web_app: true,
      has_topics_enabled: false,
      allows_users_to_create_topics: false,
    } as UserFromGetMe;
    this.bot = new Bot(config.BOT_TOKEN, { botInfo });
    this.bot.command('start', (ctx) => this.onStart(ctx));
    this.bot.on('my_chat_member', (ctx) => this.onChatMember(ctx));
    this.bot.catch((err) => this.logger.error({ err: err.error }, 'bot handler error'));
  }

  /** Повторная доставка того же update_id обрабатывается один раз (дедупликация на 24 ч). */
  async isDuplicate(updateId: number): Promise<boolean> {
    const set = await this.redis.set(`tg:update:${updateId}`, '1', 'EX', DEDUPE_TTL_S, 'NX');
    return set === null;
  }

  async handle(update: Update): Promise<void> {
    await this.bot.handleUpdate(update);
  }

  private async onStart(ctx: Context): Promise<void> {
    await ctx.reply(BOT_TEXTS_RU.start, {
      reply_markup: {
        inline_keyboard: [
          [{ text: BOT_TEXTS_RU.openApp, web_app: { url: this.config.MINIAPP_URL } }],
        ],
      },
    });
  }

  private async onChatMember(ctx: Context): Promise<void> {
    const update = ctx.myChatMember;
    if (!update || update.chat.type !== 'private') return;
    const status = update.new_chat_member.status;
    const blocked = status === 'kicked' ? true : status === 'member' ? false : null;
    if (blocked === null) return;

    const [user] = await this.db
      .select({ id: users.id, botBlocked: users.botBlocked })
      .from(users)
      .where(and(eq(users.telegramId, update.from.id), isNull(users.deletedAt)));
    if (!user || user.botBlocked === blocked) return; // неизвестный пользователь или без изменений
    const now = new Date(update.date * 1000);
    const settings = await this.settings.get();
    const type = blocked ? 'bot_blocked' : 'bot_unblocked';
    await this.db.transaction(async (tx) => {
      await tx
        .update(users)
        .set({ botBlocked: blocked, updatedAt: new Date() })
        .where(eq(users.id, user.id));
      await this.events.write(tx, { userId: user.id, name: type, occurredAt: now });
      await tx
        .insert(userLifecycleEvents)
        .values({ userId: user.id, type, date: localDate(now, settings.report_timezone) })
        .onConflictDoNothing();
    });
  }
}
