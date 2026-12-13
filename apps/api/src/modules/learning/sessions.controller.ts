import { Controller, Get, HttpCode, Post } from '@nestjs/common';
import { answerRequestSchema, startSessionRequestSchema } from '@english-bot/api-contract';
import type { z } from 'zod';
import { type AuthUser, CurrentUser } from '../../common/auth';
import { RateLimit } from '../../common/rate-limit';
import { IdParam, ZBody } from '../../common/zod';
import { HomeService } from './home.service';
import { SessionsService } from './sessions.service';

@Controller()
export class SessionsController {
  constructor(
    private readonly sessions: SessionsService,
    private readonly home: HomeService,
  ) {}

  @Post('sessions')
  start(
    @CurrentUser() user: AuthUser,
    @ZBody(startSessionRequestSchema) body: z.infer<typeof startSessionRequestSchema>,
  ) {
    return this.sessions.start(user.id, body);
  }

  @Get('sessions/active')
  active(@CurrentUser() user: AuthUser) {
    return this.sessions.active(user.id);
  }

  /** Лимит 60 ответов в минуту (BE-16). */
  @Post('sessions/:id/answers')
  @HttpCode(200)
  @RateLimit('answers')
  answer(
    @CurrentUser() user: AuthUser,
    @IdParam() id: number,
    @ZBody(answerRequestSchema) body: z.infer<typeof answerRequestSchema>,
  ) {
    return this.sessions.answer(user.id, id, body);
  }

  /** Тело не принимается: XP считается только на сервере (BE-12). */
  @Post('sessions/:id/finish')
  @HttpCode(200)
  finish(@CurrentUser() user: AuthUser, @IdParam() id: number) {
    return this.sessions.finish(user.id, id);
  }

  @Get('home')
  getHome(@CurrentUser() user: AuthUser) {
    return this.home.home(user.id);
  }

  @Get('review/due')
  reviewDue(@CurrentUser() user: AuthUser) {
    return this.home.reviewDue(user.id);
  }
}
