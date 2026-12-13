import { Body, Controller, Delete, Get, Headers, HttpCode, Patch, Post } from '@nestjs/common';
import {
  authRequestSchema,
  deleteMeRequestSchema,
  onboardingRequestSchema,
  patchMeRequestSchema,
  statsQuerySchema,
} from '@english-bot/api-contract';
import type { z } from 'zod';
import { AppError } from '../../common/app-error';
import { type AuthUser, CurrentUser, Public } from '../../common/auth';
import { ZBody, ZQuery, parseOrThrow } from '../../common/zod';
import { AuthService } from './auth.service';
import { MeService } from './me.service';
import { OnboardingService } from './onboarding.service';

@Controller()
export class UsersController {
  constructor(
    private readonly auth: AuthService,
    private readonly me: MeService,
    private readonly onboarding: OnboardingService,
  ) {}

  /** POST /auth (BE-03): `Authorization: tma <initData>`, тело `{app_session_id, platform}`. */
  @Post('auth')
  @Public()
  @HttpCode(200)
  login(
    @Headers('authorization') authorization: string | undefined,
    @ZBody(authRequestSchema) body: z.infer<typeof authRequestSchema>,
  ) {
    const [scheme, ...rest] = (authorization ?? '').split(' ');
    const initData = rest.join(' ');
    if (scheme !== 'tma' || !initData)
      throw new AppError('UNAUTHORIZED', 'Ожидается заголовок Authorization: tma <initData>');
    return this.auth.login(initData, body);
  }

  @Get('me')
  get(@CurrentUser() user: AuthUser) {
    return this.me.get(user.id);
  }

  @Patch('me')
  patch(
    @CurrentUser() user: AuthUser,
    @ZBody(patchMeRequestSchema) body: z.infer<typeof patchMeRequestSchema>,
  ) {
    return this.me.patch(user.id, body);
  }

  /** DELETE /me (BE-17): без `{"confirm": true}` — 400 CONFIRMATION_REQUIRED. */
  @Delete('me')
  @HttpCode(204)
  async remove(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    const parsed = parseOrThrow(deleteMeRequestSchema, body ?? {});
    await this.me.delete(user.id, parsed.confirm);
  }

  @Get('me/stats')
  stats(
    @CurrentUser() user: AuthUser,
    @ZQuery(statsQuerySchema) q: z.infer<typeof statsQuerySchema>,
  ) {
    return this.me.stats(user.id, q.range);
  }

  @Get('onboarding/placement-test')
  placementTest(@CurrentUser() user: AuthUser) {
    return this.onboarding.placementTest(user.id);
  }

  @Post('me/onboarding')
  @HttpCode(200)
  completeOnboarding(
    @CurrentUser() user: AuthUser,
    @ZBody(onboardingRequestSchema) body: z.infer<typeof onboardingRequestSchema>,
  ) {
    return this.onboarding.complete(user.id, body);
  }
}
