import { Injectable } from '@nestjs/common';
import type { ServerEventName } from '@english-bot/api-contract';
import { events } from '../../db/schema';
import type { DbExecutor } from '../../infra/database';

export interface ServerEvent {
  userId: number | null;
  name: ServerEventName;
  props?: Record<string, unknown>;
  appSessionId?: string | null;
  occurredAt?: Date;
}

/** Запрещённые в props ключи (ТЗ 10.1): персональные данные никогда не пишутся в события. */
const FORBIDDEN_PROP_KEYS = new Set([
  'telegram_id',
  'telegramId',
  'first_name',
  'last_name',
  'username',
  'photo_url',
  'ip',
]);

/**
 * Серверные события (AN-01) пишутся тем же исполнителем, что и бизнес-действие,
 * — при откате транзакции события нет.
 */
@Injectable()
export class EventWriter {
  async write(executor: DbExecutor, ...list: ServerEvent[]): Promise<void> {
    if (list.length === 0) return;
    const now = new Date();
    await executor.insert(events).values(
      list.map((e) => {
        const props = e.props ?? {};
        for (const key of Object.keys(props)) {
          if (FORBIDDEN_PROP_KEYS.has(key))
            throw new Error(`Недопустимый ключ props события: ${key}`);
        }
        return {
          userId: e.userId,
          name: e.name,
          appSessionId: e.appSessionId ?? null,
          occurredAt: e.occurredAt ?? now,
          receivedAt: now,
          props,
          source: 'server',
        };
      }),
    );
  }
}
