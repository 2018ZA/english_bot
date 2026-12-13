import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AppSession,
  MAX_BUFFER,
  SESSION_IDLE_MS,
  Tracker,
  type QueuedEvent,
} from '../src/analytics/tracker';

function transport() {
  const sent: QueuedEvent[][] = [];
  const beacons: QueuedEvent[][] = [];
  return {
    sent,
    beacons,
    send: vi.fn(async (events: QueuedEvent[]) => {
      sent.push(events);
    }),
    beacon: vi.fn((events: QueuedEvent[]) => {
      beacons.push(events);
    }),
  };
}

afterEach(() => vi.useRealTimers());

describe('AppSession', () => {
  it('меняет идентификатор после 30 минут бездействия', () => {
    let now = 0;
    const session = new AppSession(() => now);
    const first = session.id;
    now = SESSION_IDLE_MS - 1;
    expect(session.touch()).toBe(false);
    expect(session.id).toBe(first);
    now += SESSION_IDLE_MS + 1;
    expect(session.touch()).toBe(true);
    expect(session.id).not.toBe(first);
    expect(session.id).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe('Tracker', () => {
  it('отправляет пачками по 50 и очищает буфер', async () => {
    const t = transport();
    const tracker = new Tracker(t, new AppSession());
    for (let i = 0; i < 120; i++) tracker.screen('home');
    await tracker.flush();
    expect(t.sent.map((b) => b.length)).toEqual([50, 50, 20]);
    expect(tracker.size).toBe(0);
    expect(t.sent[0]?.[0]).toMatchObject({ name: 'screen_view', props: { screen: 'home' } });
  });

  it('ограничивает буфер, отбрасывая старые события', () => {
    const tracker = new Tracker(transport(), new AppSession());
    for (let i = 0; i < MAX_BUFFER + 25; i++) tracker.screen('home');
    expect(tracker.size).toBe(MAX_BUFFER);
  });

  it('при ошибке сети сохраняет события до следующей попытки', async () => {
    const t = transport();
    t.send.mockRejectedValueOnce(new Error('offline'));
    const tracker = new Tracker(t, new AppSession());
    tracker.screen('profile');
    await tracker.flush();
    expect(tracker.size).toBe(1);
    await tracker.flush();
    expect(tracker.size).toBe(0);
  });

  it('heartbeat пишется только когда приложение видно; при сворачивании буфер уходит beacon', () => {
    const t = transport();
    const tracker = new Tracker(t, new AppSession());
    tracker.heartbeat();
    tracker.setVisible(false);
    expect(t.beacons).toHaveLength(1);
    expect(t.beacons[0]?.[0]?.name).toBe('session_heartbeat');
    tracker.heartbeat();
    expect(tracker.size).toBe(0);
    tracker.setVisible(true);
    tracker.heartbeat();
    expect(tracker.size).toBe(1);
  });

  it('таймеры: heartbeat каждые 30 с, stop их снимает', () => {
    vi.useFakeTimers();
    const t = transport();
    t.send.mockImplementation(() => new Promise<void>(() => undefined));
    const tracker = new Tracker(t, new AppSession());
    const stop = tracker.start();
    vi.advanceTimersByTime(29_000);
    expect(tracker.size).toBe(0);
    vi.advanceTimersByTime(1_000);
    expect(tracker.size).toBe(1);
    stop();
    vi.advanceTimersByTime(120_000);
    expect(tracker.size).toBe(1);
    expect(t.send).toHaveBeenCalledTimes(1);
  });

  it('события привязаны к текущей сессии приложения', () => {
    const session = new AppSession();
    const t = transport();
    const tracker = new Tracker(t, session, () => new Date('2026-12-13T10:00:00Z'));
    tracker.screen('home');
    tracker.setVisible(false);
    expect(t.beacons[0]?.[0]).toEqual({
      name: 'screen_view',
      app_session_id: session.id,
      client_ts: '2026-12-13T10:00:00.000Z',
      props: { screen: 'home' },
    });
  });
});
