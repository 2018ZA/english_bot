import { Controller, HttpCode, Inject, Post } from '@nestjs/common';
import { telegramLoginRequestSchema } from '@english-bot/api-contract';
import { and, eq, isNull } from 'drizzle-orm';
import type { z } from 'zod';
import { AppError } from '../../common/app-error';
import { Public } from '../../common/auth';
import { RateLimiter } from '../../common/rate-limit';
import { APP_CONFIG, type AppConfig } from '../../config/config';
import { users } from '../../db/schema';
import { verifyLoginWidget } from '../../domain/login-widget';
import { DB, type Db } from '../../infra/database';
import { TOKEN_TTL_S, TokenService } from '../auth/token.service';
import { ZBody } from '../../common/zod';
import { AuditService } from './audit.service';

@Controller('admin/auth')
export class AdminAuthController {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly tokens: TokenService,
    private readonly audit: AuditService,
    private readonly limiter: RateLimiter,
  ) {}

  /**
   * Вход в веб-админку через Telegram Login Widget (ADM-01). Имя, username и фото участвуют
   * только в проверке подписи и не сохраняются.
   */
  @Post('telegram-login')
  @Public()
  @HttpCode(200)
  async login(@ZBody(telegramLoginRequestSchema) body: z.infer<typeof telegramLoginRequestSchema>) {
    const result = verifyLoginWidget(body, this.config.BOT_TOKEN, new Date());
    if (!result.ok) {
      throw result.reason === 'expired'
        ? new AppError('INIT_DATA_EXPIRED', 'Данные входа устарели')
        : new AppError('INIT_DATA_INVALID', 'Неверная подпись данных входа');
    }
    await this.limiter.consume('auth', this.limiter.telegramKey(result.telegramId), null);
    const [user] = await this.db
      .select()
      .from(users)
      .where(and(eq(users.telegramId, result.telegramId), isNull(users.deletedAt)));
    // В MVP роль admin задаётся только списком ADMIN_TELEGRAM_IDS и синхронизируется при каждом входе.
    const isEnvAdmin = this.config.ADMIN_TELEGRAM_IDS.includes(String(result.telegramId));
    if (user && !isEnvAdmin && user.role === 'admin') {
      await this.db.update(users).set({ role: 'user' }).where(eq(users.id, user.id));
    }
    if (!user || user.isBlocked || !isEnvAdmin) {
      await this.audit.log(this.db, {
        adminUserId: null,
        action: 'login_denied',
        payload: { reason: user ? 'not_admin' : 'unknown_user' },
      });
      throw new AppError('FORBIDDEN', 'Нет доступа к админке');
    }
    if (user.role !== 'admin')
      await this.db.update(users).set({ role: 'admin' }).where(eq(users.id, user.id));
    await this.audit.log(this.db, {
      adminUserId: user.id,
      action: 'login',
      payload: { via: 'login_widget' },
    });
    const { token } = this.tokens.issue({ sub: user.id, role: 'admin' });
    return {
      access_token: token,
      expires_in: TOKEN_TTL_S,
      admin: { id: user.id, role: 'admin' as const, nickname: user.nickname ?? '' },
    };
  }
}
