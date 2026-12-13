import { Injectable } from '@nestjs/common';
import {
  type ExportReport,
  EXPORT_REPORTS,
  activityQuerySchema,
  distributionQuerySchema,
  flowQuerySchema,
  periodQuerySchema,
  referralLinksQuerySchema,
  retentionQuerySchema,
} from '@english-bot/api-contract';
import { toCsv } from '@english-bot/content-schema';
import { z } from 'zod';
import { Errors } from '../../common/app-error';
import { parseOrThrow } from '../../common/zod';
import { AnalyticsService } from './analytics.service';
import { AuditService } from './audit.service';
import { ReferralLinksService } from './referral-links.service';
import { DB, type Db } from '../../infra/database';
import { Inject } from '@nestjs/common';

/** Экспорт не ограничен постраничным выводом: выгружаем все ссылки за раз. */
const LINKS_EXPORT_LIMIT = 10_000;
const BOM = '﻿';

interface Table {
  columns: string[];
  rows: Record<string, unknown>[];
  period: { from: string; to: string };
}

const linkStatsQuerySchema = periodQuerySchema.extend({
  referral_link_id: z.coerce.number().int().positive(),
});
const DOW = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

/**
 * Экспорт отчётов в CSV (ADM-07): UTF-8 с BOM и разделителем «;» — так файл корректно
 * открывается в Excel с русской локалью. Параметры — те же, что у соответствующего отчёта.
 */
@Injectable()
export class ExportService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly analytics: AnalyticsService,
    private readonly links: ReferralLinksService,
    private readonly audit: AuditService,
  ) {}

  static parseReport(value: string): ExportReport {
    if (!(EXPORT_REPORTS as readonly string[]).includes(value))
      throw Errors.notFound('NOT_FOUND', 'Неизвестный отчёт');
    return value as ExportReport;
  }

  async export(adminId: number, report: ExportReport, query: Record<string, unknown>) {
    const table = await this.table(report, query);
    const fileName = `${report}_${table.period.from}_${table.period.to}.csv`;
    await this.audit.log(this.db, {
      adminUserId: adminId,
      action: 'export',
      targetType: 'report',
      targetId: report,
      payload: { params: query, rows: table.rows.length },
    });
    return { fileName, body: BOM + toCsv(table.columns, table.rows, ';') };
  }

  private async table(report: ExportReport, query: Record<string, unknown>): Promise<Table> {
    switch (report) {
      case 'overview': {
        const p = parseOrThrow(periodQuerySchema, query);
        const r = await this.analytics.overview(p);
        return {
          period: p,
          columns: ['metric', 'value', 'previous', 'change_pct'],
          rows: Object.entries(r.metrics).map(([metric, v]) => ({ metric, ...v })),
        };
      }
      case 'activity': {
        const p = parseOrThrow(activityQuerySchema, query);
        const r = await this.analytics.activity(p);
        return {
          period: p,
          columns: ['start', 'value', 'partial', 'previous_value'],
          rows: r.series.map((s, i) => ({
            ...s,
            previous_value: r.previous_series?.[i]?.value ?? null,
          })),
        };
      }
      case 'activity-distribution': {
        const p = parseOrThrow(distributionQuerySchema, query);
        const r = await this.analytics.distribution(p);
        if (p.by === 'heatmap') {
          const matrix = r.values as number[][];
          const columns = [
            'day_of_week',
            ...Array.from({ length: 24 }, (_, h) => `h${String(h).padStart(2, '0')}`),
          ];
          return {
            period: p,
            columns,
            rows: matrix.map((hours, d) => ({
              day_of_week: DOW[d],
              ...Object.fromEntries(hours.map((v, h) => [columns[h + 1], v])),
            })),
          };
        }
        const values = r.values as number[];
        return {
          period: p,
          columns: [p.by, 'value'],
          rows: values.map((value, i) => ({ [p.by]: p.by === 'day_of_week' ? DOW[i] : i, value })),
        };
      }
      case 'users-flow': {
        const p = parseOrThrow(flowQuerySchema, query);
        const r = await this.analytics.flow(p);
        return {
          period: p,
          columns: ['start', 'new', 'churned', 'returned', 'net', 'partial'],
          rows: r.series,
        };
      }
      case 'users-sources': {
        const p = parseOrThrow(periodQuerySchema, query);
        const r = await this.analytics.sources(p);
        return {
          period: p,
          columns: ['source', 'referral_link_id', 'name', 'users'],
          rows: [
            ...r.by_source.map((s) => ({ source: s.source, users: s.users })),
            ...r.top_links.map((l) => ({ source: 'referral_link', ...l })),
          ],
        };
      }
      case 'retention': {
        const p = parseOrThrow(retentionQuerySchema, query);
        const r = await this.analytics.retention(p);
        const dayCols = r.days.map((d) => `d${d}_pct`);
        return {
          period: p,
          columns: ['cohort_start', 'size', ...dayCols],
          rows: r.rows.map((row) => ({
            cohort_start: row.cohort_start,
            size: row.size,
            ...Object.fromEntries(row.cells.map((c, i) => [dayCols[i], c.value_pct])),
          })),
        };
      }
      case 'referral-links': {
        const { from, to, ...rest } = query;
        const p = parseOrThrow(periodQuerySchema.partial(), { from, to });
        const q = parseOrThrow(referralLinksQuerySchema, { ...rest, page: 1, page_size: 100 });
        const list = await this.links.list({ ...q, page_size: LINKS_EXPORT_LIMIT });
        const today = new Date().toISOString().slice(0, 10);
        return {
          period: { from: p.from ?? 'all', to: p.to ?? today },
          columns: [
            'id',
            'name',
            'channel',
            'code',
            'url',
            'status',
            'created_at',
            'expires_at',
            'opens',
            'unique_users',
            'new_users',
            'activated',
            'retention_d7',
          ],
          rows: list.items.map(({ stats, ...link }) => ({ ...link, ...stats })),
        };
      }
      case 'referral-link-stats': {
        const p = parseOrThrow(linkStatsQuerySchema, query);
        await this.links.get(p.referral_link_id);
        const r = await this.analytics.linkStats(p.referral_link_id, p);
        return { period: p, columns: ['date', 'opens', 'new_users'], rows: r.daily_series };
      }
    }
  }
}
