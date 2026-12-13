import { Inject, Injectable } from '@nestjs/common';
import {
  CLIENT_EVENTS,
  type ClientEventName,
  clientEventPropsSchemas,
  clientEventSchema,
} from '@english-bot/api-contract';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { appSessions, events } from '../../db/schema';
import { DB, type Db } from '../../infra/database';

/** Окно допустимого client_ts (AN-01): не старше 24 ч и не позже сервера более чем на 5 мин. */
export const CLIENT_TS_MAX_AGE_MS = 24 * 60 * 60 * 1000;
export const CLIENT_TS_MAX_SKEW_MS = 5 * 60 * 1000;

@Injectable()
export class EventsService {
  constructor(@Inject(DB) private readonly db: Db) {}

  /** Принимает пакет клиентских событий; неверные события отклоняются поштучно. */
  async ingest(
    userId: number,
    raw: unknown[],
    now = new Date(),
  ): Promise<{ accepted: number; rejected: number }> {
    const candidates: {
      name: ClientEventName;
      appSessionId: string;
      occurredAt: Date;
      props: Record<string, unknown>;
    }[] = [];
    let rejected = 0;
    for (const item of raw) {
      const parsed = clientEventSchema.safeParse(item);
      if (!parsed.success || !(CLIENT_EVENTS as readonly string[]).includes(parsed.data.name)) {
        rejected++;
        continue;
      }
      const name = parsed.data.name as ClientEventName;
      const props = clientEventPropsSchemas[name].safeParse(parsed.data.props);
      const occurredAt = new Date(parsed.data.client_ts);
      const age = now.getTime() - occurredAt.getTime();
      if (!props.success || age > CLIENT_TS_MAX_AGE_MS || -age > CLIENT_TS_MAX_SKEW_MS) {
        rejected++;
        continue;
      }
      candidates.push({
        name,
        appSessionId: parsed.data.app_session_id,
        occurredAt,
        props: props.data,
      });
    }

    // Сессия приложения создаётся при /auth; клиент начинает новую после 30 минут бездействия
    // (FE-12) — такая сессия создаётся здесь по первому событию. Чужие сессии отклоняются.
    const accepted = await this.db.transaction(async (tx) => {
      const sessionIds = [...new Set(candidates.map((c) => c.appSessionId))];
      if (sessionIds.length === 0) return [];
      const fresh = sessionIds.map((id) => {
        const own = candidates
          .filter((c) => c.appSessionId === id)
          .map((c) => c.occurredAt.getTime());
        return {
          appSessionId: id,
          userId,
          startedAt: new Date(Math.min(...own)),
          lastEventAt: new Date(Math.max(...own)),
        };
      });
      await tx
        .insert(appSessions)
        .values(fresh)
        .onConflictDoNothing({ target: appSessions.appSessionId });
      const owned = await tx
        .select({ id: appSessions.appSessionId })
        .from(appSessions)
        .where(and(eq(appSessions.userId, userId), inArray(appSessions.appSessionId, sessionIds)));
      const ownedSet = new Set(owned.map((o) => o.id));
      return candidates.filter((c) => ownedSet.has(c.appSessionId));
    });
    rejected += candidates.length - accepted.length;

    if (accepted.length > 0) {
      await this.db.insert(events).values(
        accepted.map((c) => ({
          userId,
          name: c.name,
          appSessionId: c.appSessionId,
          occurredAt: c.occurredAt,
          receivedAt: now,
          props: c.props,
          source: 'client',
        })),
      );
      // Последнее событие сессии — для закрытия сессий по таймауту (AN-02).
      const latest = new Map<string, Date>();
      for (const c of accepted) {
        const prev = latest.get(c.appSessionId);
        if (!prev || prev < c.occurredAt) latest.set(c.appSessionId, c.occurredAt);
      }
      for (const [id, at] of latest) {
        await this.db
          .update(appSessions)
          .set({
            lastEventAt: sql`GREATEST(${appSessions.lastEventAt}, ${at.toISOString()}::timestamptz)`,
            startedAt: sql`LEAST(${appSessions.startedAt}, ${at.toISOString()}::timestamptz)`,
            // Запоздавшие события закрытой сессии: она будет закрыта повторно с новыми итогами.
            endedAt: null,
            durationS: null,
          })
          .where(and(eq(appSessions.appSessionId, id), eq(appSessions.userId, userId)));
      }
    }
    return { accepted: accepted.length, rejected };
  }
}
