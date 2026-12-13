import { Controller, Get, Inject } from '@nestjs/common';
import { buildOpenApi } from '@english-bot/api-contract';
import { Errors } from '../../common/app-error';
import { Public } from '../../common/auth';
import { SkipRateLimit } from '../../common/rate-limit';
import { APP_CONFIG, type AppConfig } from '../../config/config';

/** Спецификация OpenAPI из схем контракта. В production открыта только при OPENAPI_PUBLIC=true. */
@Controller()
export class OpenApiController {
  private document: Record<string, unknown> | null = null;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  @Get('openapi.json')
  @Public()
  @SkipRateLimit()
  get() {
    if (this.config.NODE_ENV === 'production' && !this.config.OPENAPI_PUBLIC)
      throw Errors.notFound();
    this.document ??= buildOpenApi(this.config.APP_VERSION);
    return this.document;
  }
}
