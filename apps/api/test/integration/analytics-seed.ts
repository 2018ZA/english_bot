import { randomUUID } from 'node:crypto';
import { DateTime } from 'luxon';
import type { Pool } from 'pg';

/**
 * Детерминированный набор данных для сверки аналитики (AN-09).
 *
 * Пишет то же, что пишет приложение: users, events, app_sessions, referral_links, referral_events,
 * lesson_attempts и строки user_lifecycle_events типов registered, bot_blocked, deleted (их пишет
 * бизнес-код). Переходы churned/returned, почасовые агрегаты и длительности сессий не пишутся:
 * их считают фоновые задачи. Пояс записи дат жизненного цикла — Europe/Moscow (пояс отчёта).
 *
 * Помимо случайных пользователей (генератор с фиксированным зерном) есть ручные случаи:
 * активность в 23:59 и 00:01 по Москве, регистрация на стыке месяцев, удалённый аккаунт,
 * приостановленная ссылка, возврат после оттока, повторная блокировка бота, повторный переход
 * по ссылке существующим пользователем.
 */

export const SEED_TZ = 'Europe/Moscow';
/** «Сейчас» для задач и отчётов: все дни удержания до D90 для осенних когорт уже прошли. */
export const SEED_NOW = new Date('2026-03-15T09:00:00Z');
export const SEED_FIRST_DAY = '2025-10-01';
export const SEED_LAST_DAY = '2026-01-31';

const MSK = { zone: SEED_TZ };
const msk = (iso: string): Date => DateTime.fromISO(iso, MSK).toJSDate();
const localDate = (d: Date): string => DateTime.fromJSDate(d, MSK).toISODate() as string;

/** mulberry32: маленький детерминированный генератор. */
function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (min: number, max: number) => min + Math.floor(next() * (max - min + 1)),
    pick: <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)] as T,
    chance: (p: number) => next() < p,
  };
}

interface EventRow {
  userId: number | null;
  name: string;
  appSessionId: string | null;
  occurredAt: Date;
  props: Record<string, unknown>;
  source: 'server' | 'client';
}

interface SessionRow {
  id: string;
  userId: number;
  startedAt: Date;
  lastEventAt: Date;
}

interface Link {
  id: number;
  status: 'active' | 'paused';
}

interface SeedUser {
  id: number;
  regAt: Date;
}

export interface SeedSummary {
  users: number;
  events: number;
  sessions: number;
  links: number[];
}

class Writer {
  readonly events: EventRow[] = [];
  readonly sessions: SessionRow[] = [];
  readonly referralEvents: {
    linkId: number;
    userId: number;
    type: 'open' | 'signup';
    isNew: boolean;
    at: Date;
  }[] = [];
  readonly attempts: { userId: number; startedAt: Date; finishedAt: Date }[] = [];
  readonly lifecycle: { userId: number; type: string; date: string }[] = [];
  private tg = 5_000_000;

  constructor(private readonly pool: Pool) {}

  /** Регистрация через /auth (BE-03, BE-04): пользователь, app_open, атрибуция ссылки. */
  async register(
    regAt: Date,
    opts: { link?: Link | null; timezone?: string; onboarded?: boolean } = {},
  ): Promise<SeedUser> {
    const link = opts.link ?? null;
    const source = !link
      ? 'organic'
      : link.status === 'active'
        ? 'referral'
        : 'organic_inactive_link';
    const onboardedAt = opts.onboarded === false ? null : new Date(regAt.getTime() + 120_000);
    const { rows } = await this.pool.query<{ id: string }>(
      `INSERT INTO users (telegram_id, timezone, acquisition_source, referral_link_id,
                          onboarding_completed_at, first_seen_at, created_at, updated_at, last_active_at)
       VALUES ($1, $2, $3, $4, $5, $6, $6, $6, $6) RETURNING id`,
      [
        this.tg++,
        opts.timezone ?? SEED_TZ,
        source,
        source === 'referral' ? link?.id : null,
        onboardedAt,
        regAt,
      ],
    );
    const user = { id: Number(rows[0]?.id), regAt };
    this.lifecycle.push({ userId: user.id, type: 'registered', date: localDate(regAt) });
    const session = this.openSession(user.id, regAt, true);
    this.server(user.id, 'user_registered', regAt, session.id);
    if (link) this.linkOpen(user.id, link, regAt, true, session.id);
    if (onboardedAt) this.server(user.id, 'onboarding_completed', onboardedAt, session.id);
    return user;
  }

  /** Повторный вход по ссылке: open с is_new = false, атрибуция не меняется. */
  reopenLink(user: SeedUser, link: Link, at: Date): void {
    const session = this.openSession(user.id, at, true);
    this.linkOpen(user.id, link, at, false, session.id);
  }

  private linkOpen(userId: number, link: Link, at: Date, isNew: boolean, sessionId: string): void {
    this.referralEvents.push({ linkId: link.id, userId, type: 'open', isNew, at });
    this.server(userId, 'referral_open', at, sessionId, { link_id: link.id, is_new: isNew });
    if (isNew && link.status === 'active') {
      this.referralEvents.push({ linkId: link.id, userId, type: 'signup', isNew: true, at });
      this.server(userId, 'referral_signup', at, sessionId, { link_id: link.id });
    }
  }

  /** Сессия приложения: через /auth (app_open) или созданная первым клиентским событием. */
  openSession(userId: number, at: Date, viaAuth: boolean): SessionRow {
    // Без /auth сессию создаёт первое клиентское событие: начало — его время (events.service).
    const first = new Date(at.getTime() + 1000);
    const start = viaAuth ? at : first;
    const s: SessionRow = { id: randomUUID(), userId, startedAt: start, lastEventAt: start };
    this.sessions.push(s);
    if (viaAuth) {
      this.server(userId, 'app_open', at, s.id, {
        platform: 'ios',
        start_param: null,
        is_new: false,
      });
    }
    this.client(s, 'screen_view', first, { screen: 'home' });
    return s;
  }

  /**
   * Учебная сессия: heartbeat каждые 30 с, ответы каждые 20 с, при `lesson` — завершённый урок.
   * Длительность определяется числом heartbeat.
   */
  study(
    userId: number,
    at: Date,
    opts: { viaAuth: boolean; heartbeats: number; answers: number; lesson: boolean },
  ): void {
    const s = this.openSession(userId, at, opts.viaAuth);
    for (let i = 1; i <= opts.heartbeats; i++) {
      this.client(s, 'session_heartbeat', new Date(at.getTime() + i * 30_000), {});
    }
    for (let i = 1; i <= opts.answers; i++) {
      this.server(userId, 'answer_submitted', new Date(at.getTime() + i * 20_000), s.id, {
        correct: i % 3 !== 0,
      });
    }
    if (opts.lesson) {
      const finishedAt = new Date(at.getTime() + (opts.answers + 1) * 20_000);
      this.server(userId, 'lesson_completed', finishedAt, s.id, { kind: 'words' });
      this.attempts.push({ userId, startedAt: at, finishedAt });
    }
  }

  /** Блокировка бота (BOT-01): событие и строка жизненного цикла, одна на день. */
  botBlocked(userId: number, at: Date, blocked: boolean): void {
    const type = blocked ? 'bot_blocked' : 'bot_unblocked';
    this.server(userId, type, at, null);
    const date = localDate(at);
    if (!this.lifecycle.some((l) => l.userId === userId && l.type === type && l.date === date)) {
      this.lifecycle.push({ userId, type, date });
    }
  }

  server(
    userId: number | null,
    name: string,
    at: Date,
    sessionId: string | null,
    props: Record<string, unknown> = {},
  ): void {
    this.events.push({
      userId,
      name,
      appSessionId: sessionId,
      occurredAt: at,
      props,
      source: 'server',
    });
  }

  private client(s: SessionRow, name: string, at: Date, props: Record<string, unknown>): void {
    this.events.push({
      userId: s.userId,
      name,
      appSessionId: s.id,
      occurredAt: at,
      props,
      source: 'client',
    });
    if (at > s.lastEventAt) s.lastEventAt = at;
  }

  async flush(): Promise<void> {
    const ev = this.events;
    await this.pool.query(
      `INSERT INTO events (user_id, name, app_session_id, occurred_at, received_at, props, source)
       SELECT * FROM unnest($1::bigint[], $2::text[], $3::uuid[], $4::timestamptz[], $4::timestamptz[], $5::jsonb[], $6::text[])`,
      [
        ev.map((e) => e.userId),
        ev.map((e) => e.name),
        ev.map((e) => e.appSessionId),
        ev.map((e) => e.occurredAt),
        ev.map((e) => JSON.stringify(e.props)),
        ev.map((e) => e.source),
      ],
    );
    const ss = this.sessions;
    await this.pool.query(
      `INSERT INTO app_sessions (app_session_id, user_id, platform, started_at, last_event_at)
       SELECT a, b, 'ios', c, d FROM unnest($1::uuid[], $2::bigint[], $3::timestamptz[], $4::timestamptz[]) AS t(a, b, c, d)`,
      [
        ss.map((s) => s.id),
        ss.map((s) => s.userId),
        ss.map((s) => s.startedAt),
        ss.map((s) => s.lastEventAt),
      ],
    );
    const re = this.referralEvents;
    await this.pool.query(
      `INSERT INTO referral_events (link_id, user_id, type, is_new_user, created_at)
       SELECT * FROM unnest($1::bigint[], $2::bigint[], $3::text[], $4::boolean[], $5::timestamptz[])`,
      [
        re.map((r) => r.linkId),
        re.map((r) => r.userId),
        re.map((r) => r.type),
        re.map((r) => r.isNew),
        re.map((r) => r.at),
      ],
    );
    const at = this.attempts;
    await this.pool.query(
      `INSERT INTO lesson_attempts (user_id, kind, status, started_at, expires_at, finished_at, correct, total, passed)
       SELECT u, 'words', 'finished', s, s + interval '24 hours', f, 5, 6, true
       FROM unnest($1::bigint[], $2::timestamptz[], $3::timestamptz[]) AS t(u, s, f)`,
      [at.map((a) => a.userId), at.map((a) => a.startedAt), at.map((a) => a.finishedAt)],
    );
    const lc = this.lifecycle;
    await this.pool.query(
      `INSERT INTO user_lifecycle_events (user_id, type, date)
       SELECT * FROM unnest($1::bigint[], $2::text[], $3::date[])`,
      [lc.map((l) => l.userId), lc.map((l) => l.type), lc.map((l) => l.date)],
    );
  }
}

/** Удаление аккаунта (BE-17): обезличивание users, account_deleted без user_id, строка deleted. */
async function deleteAccount(pool: Pool, w: Writer, userId: number, at: Date): Promise<void> {
  await pool.query(
    `UPDATE users SET telegram_id = NULL, nickname = NULL, avatar_seed = NULL, reminders_enabled = false,
       leaderboard_visible = false, lifecycle_state = 'deleted', deleted_at = $2, updated_at = $2
     WHERE id = $1`,
    [userId, at],
  );
  w.server(null, 'account_deleted', at, null, { user_hash: 'f'.repeat(32) });
  w.lifecycle.push({ userId, type: 'deleted', date: localDate(at) });
}

export async function seedAnalytics(pool: Pool): Promise<SeedSummary> {
  for (const month of [
    '2025-09-01',
    '2025-10-01',
    '2025-11-01',
    '2025-12-01',
    '2026-01-01',
    '2026-02-01',
    '2026-03-01',
  ]) {
    await pool.query('SELECT ensure_events_partition($1::date)', [month]);
  }
  const links: Link[] = [];
  for (const [code, status] of [
    ['blogA_0001', 'active'],
    ['chanB_0002', 'active'],
    ['adsC_00003', 'active'],
    ['pausedD_04', 'paused'],
  ] as const) {
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO referral_links (code, name, channel, status, created_at) VALUES ($1, $1, 'blogger', $2, '2025-09-01T00:00:00Z') RETURNING id`,
      [code, status],
    );
    links.push({ id: Number(rows[0]?.id), status });
  }
  const [linkA, linkB, linkC, paused] = links as [Link, Link, Link, Link];
  const w = new Writer(pool);
  const r = rng(20251001);
  let users = 0;

  // --- Ручные случаи ------------------------------------------------------------------------
  // Активность в 23:59 и 00:01 по Москве: разные локальные дни, один день UTC.
  const night = await w.register(msk('2025-10-10T12:00'));
  w.study(night.id, msk('2025-10-15T23:59:00'), {
    viaAuth: true,
    heartbeats: 1,
    answers: 2,
    lesson: false,
  });
  w.study(night.id, msk('2025-10-16T00:01:00'), {
    viaAuth: true,
    heartbeats: 2,
    answers: 6,
    lesson: true,
  });
  users++;

  // Регистрации на стыке месяцев по Москве (в UTC обе — 31 октября).
  for (const at of ['2025-10-31T23:59', '2025-11-01T00:01']) {
    const u = await w.register(msk(at), { link: linkB });
    w.study(u.id, new Date(msk(at).getTime() + 300_000), {
      viaAuth: false,
      heartbeats: 4,
      answers: 5,
      lesson: true,
    });
    users++;
  }

  // Удалённый аккаунт: пришёл по ссылке A, занимался неделю, удалился 20 октября.
  const gone = await w.register(msk('2025-10-03T12:00'), { link: linkA });
  for (let d = 0; d <= 7; d++) {
    const at = DateTime.fromISO('2025-10-03T18:00', MSK).plus({ days: d }).toJSDate();
    w.study(gone.id, at, { viaAuth: true, heartbeats: 6, answers: 8, lesson: true });
  }
  await deleteAccount(pool, w, gone.id, msk('2025-10-20T10:00'));
  users++;

  // Приостановленная ссылка: два новых пользователя попадают в organic_inactive_link.
  for (const at of ['2025-10-12T09:30', '2025-11-05T21:10']) {
    const u = await w.register(msk(at), { link: paused });
    w.study(u.id, new Date(msk(at).getTime() + 600_000), {
      viaAuth: false,
      heartbeats: 3,
      answers: 4,
      lesson: false,
    });
    users++;
  }

  // Возврат после оттока: пауза больше порога, затем снова отток.
  const back = await w.register(msk('2025-10-02T10:00'), { onboarded: true });
  w.study(back.id, msk('2025-10-02T10:05'), {
    viaAuth: false,
    heartbeats: 5,
    answers: 6,
    lesson: true,
  });
  w.study(back.id, msk('2025-10-25T20:00'), {
    viaAuth: true,
    heartbeats: 8,
    answers: 9,
    lesson: true,
  });
  users++;

  // Блокировка бота дважды в один день, разблокировка, ещё одна блокировка.
  const blocker = await w.register(msk('2025-10-05T15:00'), { timezone: 'Asia/Vladivostok' });
  w.study(blocker.id, msk('2025-10-05T15:10'), {
    viaAuth: false,
    heartbeats: 2,
    answers: 3,
    lesson: false,
  });
  w.botBlocked(blocker.id, msk('2025-10-07T10:00'), true);
  w.botBlocked(blocker.id, msk('2025-10-07T12:00'), false);
  w.botBlocked(blocker.id, msk('2025-10-07T23:30'), true);
  w.botBlocked(blocker.id, msk('2025-11-02T08:00'), false);
  w.botBlocked(blocker.id, msk('2025-11-20T08:00'), true);
  users++;

  // Переход на зимнее время в Европе 26.10.2025: неделя, заканчивающаяся 26 октября по Берлину,
  // длится 169 часов. Занятие в 00:30 20 октября по Берлину попадает в скользящий WAU только
  // при отсчёте окна в локальных сутках.
  const dst = await w.register(msk('2025-10-01T08:00'));
  w.study(dst.id, DateTime.fromISO('2025-10-20T00:30', { zone: 'Europe/Berlin' }).toJSDate(), {
    viaAuth: true,
    heartbeats: 2,
    answers: 3,
    lesson: false,
  });
  users++;

  // Повторный переход по ссылке существующим пользователем: open с is_new = false.
  w.reopenLink(night, linkA, msk('2025-10-18T13:00'));

  // --- Случайные пользователи ----------------------------------------------------------------
  const first = DateTime.fromISO(SEED_FIRST_DAY, MSK);
  const last = DateTime.fromISO(SEED_LAST_DAY, MSK);
  const span = Math.floor(last.diff(first, 'days').days) - 10;
  for (let i = 0; i < 120; i++) {
    const regAt = first
      .plus({ days: r.int(0, span), hours: r.int(7, 23), minutes: r.int(0, 59) })
      .toJSDate();
    const roll = r.next();
    const link =
      roll < 0.55 ? null : roll < 0.7 ? linkA : roll < 0.82 ? linkB : roll < 0.92 ? linkC : paused;
    const user = await w.register(regAt, {
      link,
      timezone: r.pick([
        'Europe/Moscow',
        'Europe/Kaliningrad',
        'Asia/Vladivostok',
        'America/New_York',
      ]),
      onboarded: r.chance(0.85),
    });
    users++;
    if (r.chance(0.1)) continue; // только зарегистрировался
    const engagement = 0.2 + r.next() * 0.6;
    let day = DateTime.fromJSDate(regAt, MSK).startOf('day');
    let breakUntil: DateTime | null = null;
    while (day <= last) {
      if (breakUntil && day < breakUntil) {
        day = day.plus({ days: 1 });
        continue;
      }
      if (r.chance(0.01)) break; // ушёл навсегда
      if (r.chance(0.04))
        breakUntil = day.plus({ days: r.int(15, 30) }); // долгая пауза
      else if (r.chance(engagement)) {
        const sessions = r.chance(0.3) ? 2 : 1;
        for (let s = 0; s < sessions; s++) {
          const at = day.plus({
            hours: s === 0 ? r.int(7, 15) : r.int(16, 23),
            minutes: r.int(0, 59),
          });
          if (at.toJSDate() < regAt) continue;
          const answers = r.int(0, 12);
          w.study(user.id, at.toJSDate(), {
            viaAuth: s === 0,
            heartbeats: r.int(0, 20),
            answers,
            lesson: answers >= 5,
          });
        }
      }
      day = day.plus({ days: 1 });
    }
    if (link && link.status === 'active' && r.chance(0.2)) {
      w.reopenLink(
        user,
        r.pick([linkA, linkB, linkC]),
        DateTime.fromJSDate(regAt)
          .plus({ days: r.int(1, 20) })
          .toJSDate(),
      );
    }
    if (r.chance(0.08)) {
      const at = DateTime.fromJSDate(regAt)
        .plus({ days: r.int(1, 40), hours: r.int(0, 23) })
        .toJSDate();
      w.botBlocked(user.id, at, true);
    }
  }

  await w.flush();
  return {
    users,
    events: w.events.length,
    sessions: w.sessions.length,
    links: links.map((l) => l.id),
  };
}
