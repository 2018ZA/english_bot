import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  activityQuerySchema,
  auditLogQuerySchema,
  createReferralLinkRequestSchema,
  distributionQuerySchema,
  flowQuerySchema,
  patchReferralLinkRequestSchema,
  patchSettingsRequestSchema,
  periodQuerySchema,
  referralLinksQuerySchema,
  retentionQuerySchema,
} from '@english-bot/api-contract';
import type { Response } from 'express';
import { memoryStorage } from 'multer';
import type { z } from 'zod';
import { Errors } from '../../common/app-error';
import { type AuthUser, CurrentUser, Roles } from '../../common/auth';
import { IdParam, ZBody, ZQuery } from '../../common/zod';
import { isReportTimezone } from '../../domain/time';
import { DB, type Db } from '../../infra/database';
import { Queues } from '../../infra/queues';
import { SettingsService } from '../settings/settings.service';
import { AnalyticsService } from './analytics.service';
import { AuditService } from './audit.service';
import {
  ContentImportService,
  IMPORT_MAX_BYTES,
  type UploadedContentFile,
} from './content-import.service';
import { ExportService } from './export.service';
import { ReferralLinksService } from './referral-links.service';

/** Все маршруты — только для роли admin (ADM-01). */
@Controller('admin')
@Roles('admin')
export class AdminController {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
    private readonly analytics: AnalyticsService,
    private readonly links: ReferralLinksService,
    private readonly imports: ContentImportService,
    private readonly exports: ExportService,
    private readonly queues: Queues,
  ) {}

  // --- Дашборд и отчёты (AN-04…AN-06) --------------------------------------------------------

  @Get('overview')
  overview(@ZQuery(periodQuerySchema) q: z.infer<typeof periodQuerySchema>) {
    this.analytics.validatePeriod(q);
    return this.analytics.overview(q);
  }

  @Get('activity')
  activity(@ZQuery(activityQuerySchema) q: z.infer<typeof activityQuerySchema>) {
    return this.analytics.activity(q);
  }

  @Get('activity/distribution')
  distribution(@ZQuery(distributionQuerySchema) q: z.infer<typeof distributionQuerySchema>) {
    return this.analytics.distribution(q);
  }

  @Get('users/flow')
  flow(@ZQuery(flowQuerySchema) q: z.infer<typeof flowQuerySchema>) {
    return this.analytics.flow(q);
  }

  @Get('users/sources')
  sources(@ZQuery(periodQuerySchema) q: z.infer<typeof periodQuerySchema>) {
    this.analytics.validatePeriod(q);
    return this.analytics.sources(q);
  }

  @Get('retention')
  retention(@ZQuery(retentionQuerySchema) q: z.infer<typeof retentionQuerySchema>) {
    return this.analytics.retention(q);
  }

  // --- Реферальные ссылки (ADM-03, AN-07) -----------------------------------------------------

  @Get('referral-links')
  listLinks(@ZQuery(referralLinksQuerySchema) q: z.infer<typeof referralLinksQuerySchema>) {
    return this.links.list(q);
  }

  @Post('referral-links')
  createLink(
    @CurrentUser() user: AuthUser,
    @ZBody(createReferralLinkRequestSchema) body: z.infer<typeof createReferralLinkRequestSchema>,
  ) {
    return this.links.create(user.id, body);
  }

  @Get('referral-links/:id')
  getLink(@IdParam() id: number) {
    return this.links.get(id);
  }

  @Patch('referral-links/:id')
  patchLink(
    @CurrentUser() user: AuthUser,
    @IdParam() id: number,
    @ZBody(patchReferralLinkRequestSchema) body: z.infer<typeof patchReferralLinkRequestSchema>,
  ) {
    return this.links.patch(user.id, id, body);
  }

  @Get('referral-links/:id/qr.png')
  @Header('Content-Type', 'image/png')
  @Header('Cache-Control', 'private, max-age=300')
  async qr(@IdParam() id: number, @Res() res: Response) {
    res.send(await this.links.qr(id));
  }

  @Get('referral-links/:id/stats')
  async linkStats(
    @IdParam() id: number,
    @ZQuery(periodQuerySchema) q: z.infer<typeof periodQuerySchema>,
  ) {
    await this.links.get(id);
    return this.analytics.linkStats(id, q);
  }

  // --- Настройки и журнал (ADM-06) ------------------------------------------------------------

  @Get('settings')
  getSettings() {
    return this.settings.load(this.db);
  }

  /**
   * Изменение настроек с записью в журнал. Смена порога оттока ставит пересчёт оттока в очередь
   * (ответ содержит recompute.churn = queued).
   */
  @Patch('settings')
  async patchSettings(
    @CurrentUser() user: AuthUser,
    @ZBody(patchSettingsRequestSchema) body: z.infer<typeof patchSettingsRequestSchema>,
  ) {
    if (body.report_timezone !== undefined && !isReportTimezone(body.report_timezone)) {
      throw Errors.validation(
        [
          {
            field: 'report_timezone',
            issue: 'Неизвестный пояс или смещение от UTC не кратно часу',
          },
        ],
        422,
      );
    }
    const result = await this.db.transaction(async (tx) => {
      let patched;
      try {
        patched = await this.settings.patch(tx, body);
      } catch (error) {
        // Итоговые значения после слияния нарушают инварианты (например, fast_ms ≥ slow_ms).
        if (error instanceof Error && error.name === 'ZodError') {
          const issues = (
            error as unknown as { issues: { path: PropertyKey[]; message: string }[] }
          ).issues;
          throw Errors.validation(
            issues.map((i) => ({ field: i.path.map(String).join('.'), issue: i.message })),
            422,
          );
        }
        throw error;
      }
      if (patched.changed.length > 0) {
        const after = Object.fromEntries(patched.changed.map((k) => [k, patched.after[k]]));
        await this.audit.log(tx, {
          adminUserId: user.id,
          action: 'settings_updated',
          targetType: 'settings',
          targetId: patched.changed.join(','),
          payload: { before: patched.before, after },
        });
      }
      return patched;
    });
    if (result.changed.length === 0) return result.after;
    await this.settings.invalidate();
    const churnChanged =
      result.changed.includes('churn_threshold_days') || result.changed.includes('report_timezone');
    if (churnChanged) {
      await this.queues.enqueue(
        'churn_recompute',
        { requested_by: user.id },
        `churn_recompute:${Date.now()}`,
      );
      return { ...result.after, recompute: { churn: 'queued' as const } };
    }
    return result.after;
  }

  @Get('audit-log')
  auditLog(@ZQuery(auditLogQuerySchema) q: z.infer<typeof auditLogQuerySchema>) {
    return this.analytics.timezone().then((tz) => this.audit.list(q, tz));
  }

  // --- Импорт контента (ADM-05) ---------------------------------------------------------------

  @Post('content/import')
  @HttpCode(200)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: IMPORT_MAX_BYTES, files: 1, fields: 10 },
    }),
  )
  import(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: UploadedContentFile | undefined,
    @Body() body: Record<string, unknown> | undefined,
  ) {
    const type = ContentImportService.parseType(body?.type);
    const dryRun = ContentImportService.parseDryRun(body?.dry_run);
    return this.imports.import(user.id, type, file, dryRun);
  }

  // --- Экспорт CSV (ADM-07) -------------------------------------------------------------------

  @Get('export/:report')
  async export(
    @CurrentUser() user: AuthUser,
    @Param('report') rawReport: string,
    @Query() query: Record<string, unknown>,
    @Res() res: Response,
  ) {
    const match = /^(.+)\.csv$/.exec(rawReport);
    if (!match) throw Errors.notFound('NOT_FOUND', 'Неизвестный отчёт');
    const report = ExportService.parseReport(match[1] as string);
    const { fileName, body } = await this.exports.export(user.id, report, { ...query });
    res
      .status(200)
      .setHeader('Content-Type', 'text/csv; charset=utf-8')
      .setHeader('Content-Disposition', `attachment; filename="${fileName}"`)
      .setHeader('Cache-Control', 'no-store')
      .send(body);
  }
}
