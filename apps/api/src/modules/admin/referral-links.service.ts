import { Inject, Injectable } from '@nestjs/common';
import {
  type CreateReferralLinkRequest,
  type ReferralLink,
  type ReferralStatus,
  REFERRAL_CODE_PATTERN,
} from '@english-bot/api-contract';
import { eq } from 'drizzle-orm';
import type { Pool } from 'pg';
import { randomBytes } from 'node:crypto';
import QRCode from 'qrcode';
import { AppError } from '../../common/app-error';
import { APP_CONFIG, type AppConfig } from '../../config/config';
import { referralLinks } from '../../db/schema';
import { localDate, toIso } from '../../domain/time';
import { DB, DB_POOL, type Db } from '../../infra/database';
import { REDIS, type Redis } from '../../infra/redis';
import { AuthService } from '../users/auth.service';
import { isUniqueViolation } from '../users/me.service';
import { SettingsService } from '../settings/settings.service';
import { AuditService } from './audit.service';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
const GENERATED_CODE_LENGTH = 10;

/** Допустимые переходы статусов (ADM-03): active ↔ paused, active|paused → archived. */
export const STATUS_TRANSITIONS: Record<ReferralStatus, readonly ReferralStatus[]> = {
  active: ['paused', 'archived'],
  paused: ['active', 'archived'],
  archived: [],
};

export function generateCode(length = GENERATED_CODE_LENGTH): string {
  const bytes = randomBytes(length);
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
}

type LinkRow = typeof referralLinks.$inferSelect;
type Stats = ReferralLink['stats'];

@Injectable()
export class ReferralLinksService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(DB_POOL) private readonly pool: Pool,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
  ) {}

  /** https://t.me/<BOT_USERNAME>/<MINIAPP_SHORT_NAME>?startapp=ref_<code> (ADM-03). */
  url(code: string): string {
    return `https://t.me/${this.config.BOT_USERNAME}/${this.config.MINIAPP_SHORT_NAME}?startapp=ref_${code}`;
  }

  private toDto(row: LinkRow, stats: Stats): ReferralLink {
    return {
      id: row.id,
      name: row.name,
      channel: row.channel as ReferralLink['channel'],
      code: row.code,
      url: this.url(row.code),
      status: row.status as ReferralStatus,
      comment: row.comment,
      expires_at: row.expiresAt ? toIso(row.expiresAt) : null,
      created_by: row.createdBy,
      created_at: toIso(row.createdAt),
      stats,
    };
  }

  async create(adminId: number, req: CreateReferralLinkRequest): Promise<ReferralLink> {
    if (req.code !== undefined && !REFERRAL_CODE_PATTERN.test(req.code)) {
      throw new AppError('REFERRAL_CODE_INVALID', 'Код: 8–12 символов A–Z, a–z, 0–9, «_» и «-»');
    }
    const explicit = req.code !== undefined;
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = req.code ?? generateCode();
      try {
        const row = await this.db.transaction(async (tx) => {
          const [created] = (await tx
            .insert(referralLinks)
            .values({
              code,
              name: req.name,
              channel: req.channel,
              comment: req.comment ?? null,
              expiresAt: req.expires_at ? new Date(req.expires_at) : null,
              createdBy: adminId,
            })
            .returning()) as [LinkRow];
          await this.audit.log(tx, {
            adminUserId: adminId,
            action: 'referral_link_created',
            targetType: 'referral_link',
            targetId: created.id,
            payload: { code, name: req.name, channel: req.channel },
          });
          return created;
        });
        await AuthService.invalidateLinkCache(this.redis, code);
        return this.toDto(row, emptyStats());
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
        if (explicit) throw new AppError('REFERRAL_CODE_TAKEN', 'Такой код уже используется');
      }
    }
    throw new Error('Не удалось сгенерировать уникальный код');
  }

  async get(id: number): Promise<ReferralLink> {
    const row = await this.row(id);
    const stats = await this.allTimeStats([id]);
    return this.toDto(row, stats.get(id) ?? emptyStats());
  }

  private async row(id: number): Promise<LinkRow> {
    const [row] = await this.db.select().from(referralLinks).where(eq(referralLinks.id, id));
    if (!row) throw new AppError('REFERRAL_LINK_NOT_FOUND', 'Ссылка не найдена');
    return row;
  }

  async patch(
    adminId: number,
    id: number,
    patch: {
      name?: string;
      comment?: string | null;
      expires_at?: string | null;
      status?: ReferralStatus;
    },
  ): Promise<ReferralLink> {
    const before = await this.row(id);
    if (before.status === 'archived')
      throw new AppError('REFERRAL_LINK_ARCHIVED', 'Архивная ссылка не изменяется');
    if (
      patch.status &&
      patch.status !== before.status &&
      !STATUS_TRANSITIONS[before.status as ReferralStatus].includes(patch.status)
    ) {
      throw new AppError(
        'REFERRAL_LINK_ARCHIVED',
        `Переход ${before.status} → ${patch.status} недопустим`,
      );
    }
    const updated = await this.db.transaction(async (tx) => {
      const [row] = (await tx
        .update(referralLinks)
        .set({
          name: patch.name,
          comment: patch.comment,
          expiresAt:
            patch.expires_at === undefined
              ? undefined
              : patch.expires_at
                ? new Date(patch.expires_at)
                : null,
          status: patch.status,
          updatedAt: new Date(),
        })
        .where(eq(referralLinks.id, id))
        .returning()) as [LinkRow];
      await this.audit.log(tx, {
        adminUserId: adminId,
        action: 'referral_link_updated',
        targetType: 'referral_link',
        targetId: id,
        payload: {
          before: {
            name: before.name,
            comment: before.comment,
            status: before.status,
            expires_at: before.expiresAt,
          },
          after: patch,
        },
      });
      return row;
    });
    await AuthService.invalidateLinkCache(this.redis, updated.code);
    return this.get(updated.id);
  }

  async qr(id: number): Promise<Buffer> {
    const row = await this.row(id);
    return QRCode.toBuffer(this.url(row.code), {
      type: 'png',
      width: 512,
      margin: 2,
      errorCorrectionLevel: 'M',
    });
  }

  async list(q: {
    page: number;
    page_size: number;
    q?: string;
    status?: ReferralStatus;
    channel?: string;
    include_archived: boolean;
    sort: string;
    order: 'asc' | 'desc';
  }) {
    const rows = await this.db.select().from(referralLinks);
    const needle = q.q?.toLowerCase();
    const filtered = rows.filter(
      (r) =>
        (!needle || r.name.toLowerCase().includes(needle)) &&
        (q.status ? r.status === q.status : q.include_archived || r.status !== 'archived') &&
        (!q.channel || r.channel === q.channel),
    );
    const stats = await this.allTimeStats(filtered.map((r) => r.id));
    const items = filtered.map((r) => this.toDto(r, stats.get(r.id) ?? emptyStats()));
    const key = (item: ReferralLink): string | number | null => {
      if (q.sort in item.stats) return item.stats[q.sort as keyof Stats];
      return item[q.sort as keyof ReferralLink] as string | number | null;
    };
    items.sort((a, b) => {
      const x = key(a);
      const y = key(b);
      const cmp = x === y ? b.id - a.id : x === null ? -1 : y === null ? 1 : x < y ? -1 : 1;
      return q.order === 'asc' ? cmp : -cmp;
    });
    const start = (q.page - 1) * q.page_size;
    return {
      items: items.slice(start, start + q.page_size),
      page: q.page,
      page_size: q.page_size,
      total: items.length,
    };
  }

  /** Статистика за всё время (те же формулы, что AN-07). */
  async allTimeStats(ids: number[], now = new Date()): Promise<Map<number, Stats>> {
    if (ids.length === 0) return new Map();
    const tz = (await this.settings.get()).report_timezone;
    const today = localDate(now, tz);
    const { rows } = await this.pool.query<{
      id: number;
      opens: number;
      unique_users: number;
      new_users: number;
      activated: number;
      d7_eligible: number;
      d7_retained: number;
    }>(
      `WITH members AS (
         SELECT u.id AS user_id, u.referral_link_id AS link_id, e.date AS reg, u.deleted_at
         FROM users u JOIN user_lifecycle_events e ON e.user_id = u.id AND e.type = 'registered'
         WHERE u.acquisition_source = 'referral' AND u.referral_link_id = ANY($1::bigint[])
       )
       SELECT l.id,
         (SELECT COUNT(*) FROM referral_events re WHERE re.link_id = l.id AND re.type = 'open')::int AS opens,
         (SELECT COUNT(DISTINCT re.user_id) FROM referral_events re WHERE re.link_id = l.id AND re.type = 'open')::int AS unique_users,
         (SELECT COUNT(*) FROM members m WHERE m.link_id = l.id)::int AS new_users,
         (SELECT COUNT(*) FROM members m WHERE m.link_id = l.id AND EXISTS (
            SELECT 1 FROM lesson_attempts a WHERE a.user_id = m.user_id AND a.status = 'finished'))::int AS activated,
         (SELECT COUNT(*) FROM members m WHERE m.link_id = l.id AND m.reg + 7 < $2::date)::int AS d7_eligible,
         (SELECT COUNT(*) FROM members m WHERE m.link_id = l.id AND m.reg + 7 < $2::date AND EXISTS (
            SELECT 1 FROM user_activity_hourly h WHERE h.user_id = m.user_id AND h.learning_events > 0
              AND (h.hour_utc AT TIME ZONE $3)::date = m.reg + 7
              AND (m.deleted_at IS NULL OR (m.deleted_at AT TIME ZONE $3)::date > m.reg + 7)))::int AS d7_retained
       FROM referral_links l WHERE l.id = ANY($1::bigint[])`,
      [ids, today, tz],
    );
    return new Map(
      rows.map((r) => [
        r.id,
        {
          opens: r.opens,
          unique_users: r.unique_users,
          new_users: r.new_users,
          activated: r.activated,
          retention_d7:
            r.d7_eligible > 0 ? Math.round((r.d7_retained / r.d7_eligible) * 1000) / 1000 : null,
        },
      ]),
    );
  }
}

function emptyStats(): Stats {
  return { opens: 0, unique_users: 0, new_users: 0, activated: 0, retention_d7: null };
}
