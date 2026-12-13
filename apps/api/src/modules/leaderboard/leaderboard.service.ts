import { Inject, Injectable } from '@nestjs/common';
import type { LeaderboardPeriod, LeaderboardResponse } from '@english-bot/api-contract';
import { and, eq, gte, inArray, isNull, sql } from 'drizzle-orm';
import { leaderboardPeriods, users, xpLedger } from '../../db/schema';
import {
  decodeReachedAt,
  decodeXp,
  encodeScore,
  leaderboardKey,
  periodStart,
} from '../../domain/leaderboard';
import { toIso } from '../../domain/time';
import { DB, type Db } from '../../infra/database';
import { REDIS, type Redis } from '../../infra/redis';

export const PERIODS: readonly LeaderboardPeriod[] = ['week', 'month', 'all'];
const TOP_SIZE = 100;
const TOP_TTL_S = 120;
const TIE_BASE = 1_000_000_000;

interface TopCache {
  updated_at: string;
  items: { rank: number; user_id: number; nickname: string; avatar_seed: string; xp: number }[];
}

// Атомарно прибавляет XP к score, обновляя «время последнего начисления» (BE-15).
const AWARD_LUA = `
local score = redis.call('ZSCORE', KEYS[1], ARGV[1])
local xp = 0
if score then xp = math.floor(tonumber(score) / ${TIE_BASE}) end
xp = xp + tonumber(ARGV[2])
redis.call('ZADD', KEYS[1], xp * ${TIE_BASE} + tonumber(ARGV[3]), ARGV[1])
return xp
`;

/**
 * Рейтинги в Redis sorted sets: lb:week:<понедельник>, lb:month:<YYYY-MM>, lb:all.
 * Источник истины — xp_ledger; sorted sets пересобираются ночной сверкой.
 */
@Injectable()
export class LeaderboardService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  /** Начисление XP после коммита урока (BE-12). */
  async award(userId: number, xp: number, at: Date): Promise<void> {
    if (xp <= 0) return;
    const pipeline = this.redis.pipeline();
    for (const period of PERIODS) {
      const start = periodStart(period, at).instant;
      const tie = encodeScore(0, at, start);
      pipeline.eval(AWARD_LUA, 1, leaderboardKey(period, at), String(userId), xp, tie);
    }
    await pipeline.exec();
  }

  /** Убирает пользователя из всех текущих рейтингов и кешей топа (скрытие, блокировка, удаление). */
  async remove(userId: number, now = new Date()): Promise<void> {
    const pipeline = this.redis.pipeline();
    for (const period of PERIODS) {
      pipeline.zrem(leaderboardKey(period, now), String(userId));
      pipeline.del(this.topKey(period, now));
    }
    await pipeline.exec();
  }

  /** Сбрасывает кеши топ-100 (смена псевдонима): пересоберутся при следующем запросе. */
  async invalidateTop(now = new Date()): Promise<void> {
    await this.redis.del(...PERIODS.map((p) => this.topKey(p, now)));
  }

  /** Восстанавливает XP текущих периодов из xp_ledger при возврате видимости (BE-15). */
  async restore(userId: number, now = new Date()): Promise<void> {
    const pipeline = this.redis.pipeline();
    for (const period of PERIODS) {
      const start = periodStart(period, now).instant;
      const [row] = await this.db
        .select({
          xp: sql<number>`COALESCE(SUM(${xpLedger.amount}), 0)::int`,
          last: sql<Date | null>`MAX(${xpLedger.createdAt})`,
        })
        .from(xpLedger)
        .where(and(eq(xpLedger.userId, userId), gte(xpLedger.createdAt, start)));
      const key = leaderboardKey(period, now);
      if (row && row.xp > 0 && row.last) {
        pipeline.zadd(key, encodeScore(row.xp, new Date(row.last), start), String(userId));
      } else {
        pipeline.zrem(key, String(userId));
      }
      pipeline.del(this.topKey(period, now));
    }
    await pipeline.exec();
  }

  async get(
    period: LeaderboardPeriod,
    userId: number,
    now = new Date(),
  ): Promise<LeaderboardResponse> {
    const top = await this.getTop(period, now);
    const [me] = await this.db
      .select({ visible: users.leaderboardVisible })
      .from(users)
      .where(eq(users.id, userId));
    const key = leaderboardKey(period, now);
    const [rank, score] = await Promise.all([
      this.redis.zrevrank(key, String(userId)),
      this.redis.zscore(key, String(userId)),
    ]);
    const xp = score ? decodeXp(Number(score)) : 0;
    return {
      period,
      period_start: period === 'all' ? null : periodStart(period, now).date,
      updated_at: top.updated_at,
      items: top.items.map(({ user_id, ...item }) => ({ ...item, is_me: user_id === userId })),
      me: {
        rank: rank !== null && xp > 0 ? rank + 1 : null,
        xp,
        hidden: me ? !me.visible : true,
      },
    };
  }

  /** Место в недельном рейтинге или null (BE-14). */
  async weekRank(userId: number, now = new Date()): Promise<number | null> {
    const key = leaderboardKey('week', now);
    const [rank, score] = await Promise.all([
      this.redis.zrevrank(key, String(userId)),
      this.redis.zscore(key, String(userId)),
    ]);
    return rank !== null && score && decodeXp(Number(score)) > 0 ? rank + 1 : null;
  }

  async getTop(period: LeaderboardPeriod, now = new Date()): Promise<TopCache> {
    const cached = await this.redis.get(this.topKey(period, now));
    if (cached) return JSON.parse(cached) as TopCache;
    return this.rebuildTop(period, now);
  }

  /** Пересборка кеша топ-100 (worker раз в минуту и при промахе кеша). */
  async rebuildTop(period: LeaderboardPeriod, now = new Date()): Promise<TopCache> {
    const raw = await this.redis.zrevrange(
      leaderboardKey(period, now),
      0,
      TOP_SIZE - 1,
      'WITHSCORES',
    );
    const entries: { userId: number; xp: number }[] = [];
    for (let i = 0; i < raw.length; i += 2) {
      entries.push({ userId: Number(raw[i]), xp: decodeXp(Number(raw[i + 1])) });
    }
    const ids = entries.map((e) => e.userId);
    const profiles = ids.length
      ? await this.db
          .select({ id: users.id, nickname: users.nickname, avatarSeed: users.avatarSeed })
          .from(users)
          .where(inArray(users.id, ids))
      : [];
    const byId = new Map(profiles.map((p) => [p.id, p]));
    const items = entries
      .filter((e) => e.xp > 0 && byId.get(e.userId)?.nickname)
      .map((e, i) => {
        const p = byId.get(e.userId) as { nickname: string; avatarSeed: string | null };
        return {
          rank: i + 1,
          user_id: e.userId,
          nickname: p.nickname,
          avatar_seed: p.avatarSeed ?? '',
          xp: e.xp,
        };
      });
    const value: TopCache = { updated_at: toIso(now), items };
    await this.redis.set(this.topKey(period, now), JSON.stringify(value), 'EX', TOP_TTL_S);
    return value;
  }

  /**
   * Ночная сверка (BE-15): пересобирает sorted sets текущих периодов из xp_ledger.
   * Возвращает число расхождений, найденных до пересборки.
   */
  async reconcile(now = new Date()): Promise<number> {
    let mismatches = 0;
    for (const period of PERIODS) {
      const start = periodStart(period, now).instant;
      const key = leaderboardKey(period, now);
      const rows = await this.db
        .select({
          userId: xpLedger.userId,
          xp: sql<number>`SUM(${xpLedger.amount})::int`,
          last: sql<Date>`MAX(${xpLedger.createdAt})`,
        })
        .from(xpLedger)
        .innerJoin(users, eq(users.id, xpLedger.userId))
        .where(
          and(
            gte(xpLedger.createdAt, start),
            eq(users.leaderboardVisible, true),
            eq(users.isBlocked, false),
            isNull(users.deletedAt),
          ),
        )
        .groupBy(xpLedger.userId);
      const expected = new Map(rows.filter((r) => r.xp > 0).map((r) => [String(r.userId), r]));
      const actualRaw = await this.redis.zrange(key, 0, -1, 'WITHSCORES');
      const actual = new Map<string, number>();
      for (let i = 0; i < actualRaw.length; i += 2)
        actual.set(actualRaw[i] as string, decodeXp(Number(actualRaw[i + 1])));
      for (const [id, xp] of actual) if (expected.get(id)?.xp !== xp) mismatches++;
      for (const id of expected.keys()) if (!actual.has(id)) mismatches++;

      const tmp = `${key}:rebuild`;
      const pipeline = this.redis.pipeline().del(tmp);
      for (const [id, r] of expected)
        pipeline.zadd(tmp, encodeScore(r.xp, new Date(r.last), start), id);
      if (expected.size > 0) pipeline.rename(tmp, key);
      else pipeline.del(key);
      pipeline.del(this.topKey(period, now));
      await pipeline.exec();
    }
    return mismatches;
  }

  /**
   * Снимок закрытого периода (BE-15) в leaderboard_periods. `closedAt` — любой момент внутри
   * закрываемого периода. Идемпотентно (upsert по ключу).
   */
  async snapshot(period: 'week' | 'month', closedAt: Date): Promise<number> {
    const key = leaderboardKey(period, closedAt);
    const { date, instant } = periodStart(period, closedAt);
    const raw = await this.redis.zrevrange(key, 0, -1, 'WITHSCORES');
    const rows: (typeof leaderboardPeriods.$inferInsert)[] = [];
    for (let i = 0; i < raw.length; i += 2) {
      const score = Number(raw[i + 1]);
      const xp = decodeXp(score);
      if (xp <= 0) continue;
      rows.push({
        periodType: period,
        periodStart: date,
        userId: Number(raw[i]),
        xp,
        rank: rows.length + 1,
        reachedAt: decodeReachedAt(score, instant),
      });
    }
    for (let i = 0; i < rows.length; i += 1000) {
      await this.db
        .insert(leaderboardPeriods)
        .values(rows.slice(i, i + 1000))
        .onConflictDoUpdate({
          target: [
            leaderboardPeriods.periodType,
            leaderboardPeriods.periodStart,
            leaderboardPeriods.userId,
          ],
          set: {
            xp: sql`excluded.xp`,
            rank: sql`excluded.rank`,
            reachedAt: sql`excluded.reached_at`,
          },
        });
    }
    return rows.length;
  }

  private topKey(period: LeaderboardPeriod, now: Date): string {
    return `${leaderboardKey(period, now)}:top`;
  }
}
