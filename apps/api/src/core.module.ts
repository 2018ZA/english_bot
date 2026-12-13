import { Global, Module } from '@nestjs/common';
import { RateLimiter } from './common/rate-limit';
import { Queues } from './infra/queues';
import { LessonContent } from './modules/learning/lesson-content';
import { TokenService } from './modules/auth/token.service';
import { ContentService } from './modules/content/content.service';
import { EventWriter } from './modules/events/event-writer';
import { LeaderboardService } from './modules/leaderboard/leaderboard.service';
import { SettingsService } from './modules/settings/settings.service';

/** Общие сервисы, нужные и API, и worker, и админке. */
@Global()
@Module({
  providers: [
    TokenService,
    RateLimiter,
    SettingsService,
    EventWriter,
    LeaderboardService,
    ContentService,
    LessonContent,
    Queues,
  ],
  exports: [
    TokenService,
    RateLimiter,
    SettingsService,
    EventWriter,
    LeaderboardService,
    ContentService,
    LessonContent,
    Queues,
  ],
})
export class CoreModule {}
