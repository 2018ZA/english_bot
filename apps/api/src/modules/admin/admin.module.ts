import { Module } from '@nestjs/common';
import { AdminAuthController } from './admin-auth.controller';
import { AdminController } from './admin.controller';
import { AnalyticsService } from './analytics.service';
import { AuditService } from './audit.service';
import { ContentImportService } from './content-import.service';
import { ExportService } from './export.service';
import { ReferralLinksService } from './referral-links.service';

/** Веб-админка: вход, отчёты, реферальные ссылки, настройки, импорт и экспорт (ADM-01…ADM-07). */
@Module({
  controllers: [AdminAuthController, AdminController],
  providers: [
    AuditService,
    AnalyticsService,
    ReferralLinksService,
    ContentImportService,
    ExportService,
  ],
})
export class AdminModule {}
