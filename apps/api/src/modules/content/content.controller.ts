import { Controller, Get } from '@nestjs/common';
import { cheatsheetQuerySchema, topicsQuerySchema } from '@english-bot/api-contract';
import type { z } from 'zod';
import { type AuthUser, CurrentUser } from '../../common/auth';
import { IdParam, ZQuery } from '../../common/zod';
import { ContentService } from './content.service';

@Controller()
export class ContentController {
  constructor(private readonly content: ContentService) {}

  /** GET /topics (BE-07): каталог с прогрессом; фильтр по уровню и поиск (короткий поиск — 400). */
  @Get('topics')
  topics(@CurrentUser() user: AuthUser, @ZQuery(topicsQuerySchema, 400) q: z.infer<typeof topicsQuerySchema>) {
    return this.content.listTopics(user.id, q);
  }

  @Get('topics/:id')
  topic(@CurrentUser() user: AuthUser, @IdParam() id: number) {
    return this.content.getTopic(user.id, id);
  }

  @Get('content/sources')
  sources() {
    return this.content.sources();
  }

  @Get('grammar/sections')
  sections(@CurrentUser() user: AuthUser) {
    return this.content.sections(user.id);
  }

  @Get('grammar/lessons/:id')
  lesson(@CurrentUser() user: AuthUser, @IdParam() id: number) {
    return this.content.lesson(user.id, id);
  }

  @Get('grammar/cheatsheet')
  cheatsheet(@ZQuery(cheatsheetQuerySchema) q: z.infer<typeof cheatsheetQuerySchema>) {
    return this.content.cheatsheet(q.section);
  }
}
