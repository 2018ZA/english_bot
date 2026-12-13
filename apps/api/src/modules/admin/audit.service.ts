import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, gte, lt, sql } from 'drizzle-orm';
import { adminAuditLog, users } from '../../db/schema';
import { addDays, startOfLocalDay, toIso } from '../../domain/time';
import { DB, type Db, type DbExecutor } from '../../infra/database';

export interface AuditEntry {
  adminUserId: number | null;
  action: string;
  targetType?: string | null;
  targetId?: string | number | null;
  payload?: Record<string, unknown>;
}

/** Журнал действий админов (ADM-01, ADM-06). Payload — без персональных данных. */
@Injectable()
export class AuditService {
  constructor(@Inject(DB) private readonly db: Db) {}

  async log(executor: DbExecutor, entry: AuditEntry): Promise<void> {
    await executor.insert(adminAuditLog).values({
      adminUserId: entry.adminUserId,
      action: entry.action,
      targetType: entry.targetType ?? null,
      targetId:
        entry.targetId === undefined || entry.targetId === null ? null : String(entry.targetId),
      payload: entry.payload ?? {},
    });
  }

  async list(
    q: {
      page: number;
      page_size: number;
      from?: string;
      to?: string;
      action?: string;
      admin_id?: number;
    },
    tz: string,
  ) {
    const conditions = [];
    if (q.from) conditions.push(gte(adminAuditLog.createdAt, startOfLocalDay(q.from, tz)));
    if (q.to) conditions.push(lt(adminAuditLog.createdAt, startOfLocalDay(addDays(q.to, 1), tz)));
    if (q.action) conditions.push(eq(adminAuditLog.action, q.action));
    if (q.admin_id) conditions.push(eq(adminAuditLog.adminUserId, q.admin_id));
    const where = conditions.length ? and(...conditions) : undefined;
    const [count] = await this.db
      .select({ n: sql<number>`COUNT(*)::int` })
      .from(adminAuditLog)
      .where(where);
    const rows = await this.db
      .select({
        id: adminAuditLog.id,
        admin_user_id: adminAuditLog.adminUserId,
        admin_nickname: users.nickname,
        action: adminAuditLog.action,
        target_type: adminAuditLog.targetType,
        target_id: adminAuditLog.targetId,
        payload: adminAuditLog.payload,
        created_at: adminAuditLog.createdAt,
      })
      .from(adminAuditLog)
      .leftJoin(users, eq(users.id, adminAuditLog.adminUserId))
      .where(where)
      .orderBy(desc(adminAuditLog.createdAt), desc(adminAuditLog.id))
      .limit(q.page_size)
      .offset((q.page - 1) * q.page_size);
    return {
      items: rows.map((r) => ({ ...r, created_at: toIso(r.created_at) })),
      page: q.page,
      page_size: q.page_size,
      total: count?.n ?? 0,
    };
  }
}
