import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthGuard } from './common/auth';
import { RateLimitGuard } from './common/rate-limit';
import { InfraModule } from './infra/infra.module';
import { AdminModule } from './modules/admin/admin.module';
import { BotController } from './modules/bot/bot.controller';
import { BotService } from './modules/bot/bot.service';
import { ContentController } from './modules/content/content.controller';
import { EventsController } from './modules/events/events.controller';
import { EventsService } from './modules/events/events.service';
import { HealthController } from './modules/health/health.controller';
import { OpenApiController } from './modules/health/openapi.controller';
import { LeaderboardController } from './modules/leaderboard/leaderboard.controller';
import { HomeService } from './modules/learning/home.service';
import { SessionsController } from './modules/learning/sessions.controller';
import { SessionsService } from './modules/learning/sessions.service';
import { AuthService } from './modules/users/auth.service';
import { MeService } from './modules/users/me.service';
import { OnboardingService } from './modules/users/onboarding.service';
import { UsersController } from './modules/users/users.controller';
import { CoreModule } from './core.module';

/** HTTP-приложение: REST API /api/v1 и webhook бота. */
@Module({
  imports: [InfraModule, CoreModule, AdminModule],
  controllers: [
    HealthController,
    OpenApiController,
    UsersController,
    ContentController,
    SessionsController,
    LeaderboardController,
    EventsController,
    BotController,
  ],
  providers: [
    // Порядок важен: сначала авторизация, затем лимиты по user_id.
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: RateLimitGuard },
    AuthService,
    MeService,
    OnboardingService,
    SessionsService,
    HomeService,
    EventsService,
    BotService,
  ],
})
export class AppModule {}
