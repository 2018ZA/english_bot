import { Body, Controller, Headers, HttpCode, Inject, Post } from '@nestjs/common';
import type { Update } from 'grammy/types';
import { timingSafeEqual } from 'node:crypto';
import { AppError } from '../../common/app-error';
import { Public } from '../../common/auth';
import { APP_CONFIG, type AppConfig } from '../../config/config';
import { LOGGER, type Logger } from '../../infra/logger';
import { BotService } from './bot.service';

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

@Controller('telegram')
export class BotController {
  constructor(
    private readonly bot: BotService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {}

  /** Webhook (BOT-01): проверка секрета; ответ 200 сразу, обработка — асинхронно. */
  @Post('webhook')
  @Public()
  @HttpCode(200)
  async webhook(
    @Headers('x-telegram-bot-api-secret-token') secret: string | undefined,
    @Body() update: Update,
  ) {
    if (!secret || !safeEqual(secret, this.config.TELEGRAM_WEBHOOK_SECRET)) {
      throw new AppError('UNAUTHORIZED', 'Неверный секрет webhook');
    }
    if (typeof update?.update_id !== 'number') return { ok: true };
    if (await this.bot.isDuplicate(update.update_id)) return { ok: true };
    void this.bot
      .handle(update)
      .catch((err: unknown) =>
        this.logger.error({ err, update_id: update.update_id }, 'webhook update failed'),
      );
    return { ok: true };
  }
}
