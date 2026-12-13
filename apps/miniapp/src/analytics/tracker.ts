import {
  type ClientEventName,
  HEARTBEAT_INTERVAL_S,
  MAX_EVENTS_PER_BATCH,
  type Screen,
} from '@english-bot/api-contract/client';

/** Пауза, после которой начинается новая сессия приложения (AN-02). */
export const SESSION_IDLE_MS = 30 * 60 * 1000;
export const MAX_BUFFER = 200;
export const FLUSH_INTERVAL_MS = 30_000;

export interface QueuedEvent {
  name: ClientEventName;
  app_session_id: string;
  client_ts: string;
  props: Record<string, unknown>;
}

export interface TrackerTransport {
  send(events: QueuedEvent[]): Promise<void>;
  /** Отправка при сворачивании (fetch keepalive), без ожидания ответа. */
  beacon(events: QueuedEvent[]): void;
}

const uuid = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
      });

/** Идентификатор сессии приложения: новый при запуске и после 30 минут бездействия. */
export class AppSession {
  private current = uuid();
  private lastActivity: number;

  constructor(private readonly now: () => number = Date.now) {
    this.lastActivity = now();
  }

  get id(): string {
    return this.current;
  }

  /** Отмечает активность; возвращает true, если началась новая сессия. */
  touch(): boolean {
    const t = this.now();
    const rotated = t - this.lastActivity > SESSION_IDLE_MS;
    if (rotated) this.current = uuid();
    this.lastActivity = t;
    return rotated;
  }
}

/**
 * Буфер клиентских событий (FE-12). Ошибки отправки не влияют на интерфейс; буфер ограничен,
 * старые события отбрасываются. В событиях нет персональных данных и свободного текста.
 */
export class Tracker {
  private buffer: QueuedEvent[] = [];
  private sending = false;
  private visible = true;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private flushTimer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly transport: TrackerTransport,
    readonly session: AppSession,
    private readonly now: () => Date = () => new Date(),
  ) {}

  get size(): number {
    return this.buffer.length;
  }

  screen(screen: Screen): void {
    this.push('screen_view', { screen });
  }

  heartbeat(): void {
    if (this.visible) this.push('session_heartbeat', {});
  }

  private push(name: ClientEventName, props: Record<string, unknown>): void {
    this.session.touch();
    this.buffer.push({
      name,
      app_session_id: this.session.id,
      client_ts: this.now().toISOString(),
      props,
    });
    if (this.buffer.length > MAX_BUFFER) this.buffer.splice(0, this.buffer.length - MAX_BUFFER);
  }

  async flush(): Promise<void> {
    if (this.sending || this.buffer.length === 0) return;
    this.sending = true;
    try {
      while (this.buffer.length > 0) {
        const batch = this.buffer.slice(0, MAX_EVENTS_PER_BATCH);
        await this.transport.send(batch);
        this.buffer.splice(0, batch.length);
      }
    } catch {
      // Сеть недоступна: повторим в следующем цикле.
    } finally {
      this.sending = false;
    }
  }

  /** Сворачивание: heartbeat останавливается, буфер уходит keepalive-запросом. */
  setVisible(visible: boolean): void {
    if (visible === this.visible) return;
    this.visible = visible;
    if (visible) {
      this.session.touch();
      return;
    }
    while (this.buffer.length > 0)
      this.transport.beacon(this.buffer.splice(0, MAX_EVENTS_PER_BATCH));
  }

  start(): () => void {
    this.heartbeatTimer = setInterval(() => this.heartbeat(), HEARTBEAT_INTERVAL_S * 1000);
    this.flushTimer = setInterval(() => void this.flush(), FLUSH_INTERVAL_MS);
    return () => this.stop();
  }

  stop(): void {
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    if (this.flushTimer) clearInterval(this.flushTimer);
    this.heartbeatTimer = null;
    this.flushTimer = null;
  }
}
