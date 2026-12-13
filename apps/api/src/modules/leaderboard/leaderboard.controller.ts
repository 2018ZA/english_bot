import { Controller, Get } from '@nestjs/common';
import { leaderboardQuerySchema } from '@english-bot/api-contract';
import type { z } from 'zod';
import { type AuthUser, CurrentUser } from '../../common/auth';
import { ZQuery } from '../../common/zod';
import { LeaderboardService } from './leaderboard.service';

@Controller('leaderboard')
export class LeaderboardController {
  constructor(private readonly leaderboard: LeaderboardService) {}

  @Get()
  get(
    @CurrentUser() user: AuthUser,
    @ZQuery(leaderboardQuerySchema) q: z.infer<typeof leaderboardQuerySchema>,
  ) {
    return this.leaderboard.get(q.period, user.id);
  }
}
