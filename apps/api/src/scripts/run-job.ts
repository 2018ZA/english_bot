import { Queue, QueueEvents } from 'bullmq';
import { JOB_NAMES, JOBS_QUEUE, type JobName, redisConnection } from '../infra/queues';

/**
 * Ручной запуск фоновой задачи: ставит её в очередь и ждёт, пока worker выполнит.
 *   run-job leaderboard_reconcile
 *   run-job leaderboard_snapshot '{"period":"week"}'
 * Выполняет работающий worker — тот же код, те же блокировки и метрики, что и по расписанию.
 */
export function parseJobArgs(args: string[]): { name: JobName; data: Record<string, unknown> } {
  const [name, raw] = args;
  if (!name || !(JOB_NAMES as readonly string[]).includes(name)) {
    throw new Error(`Задача: ${JOB_NAMES.join(' | ')}`);
  }
  let data: unknown = {};
  if (raw) {
    try {
      data = JSON.parse(raw);
    } catch {
      throw new Error('Данные задачи — JSON-объект, например {"period":"week"}');
    }
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    throw new Error('Данные задачи — JSON-объект, например {"period":"week"}');
  }
  return { name: name as JobName, data: data as Record<string, unknown> };
}

async function main(): Promise<void> {
  const { name, data } = parseJobArgs(process.argv.slice(2));
  const url = process.env.REDIS_URL;
  if (!url) throw new Error('REDIS_URL не задан');
  const connection = redisConnection(url);
  const queue = new Queue(JOBS_QUEUE, { connection });
  const events = new QueueEvents(JOBS_QUEUE, { connection });
  try {
    await events.waitUntilReady();
    const job = await queue.add(name, data, { attempts: 1, removeOnComplete: 100 });
    process.stdout.write(`Задача ${name} (#${job.id}) в очереди, ждём worker…\n`);
    const result: unknown = await job.waitUntilFinished(events, 10 * 60_000);
    process.stdout.write(`${JSON.stringify(result ?? null)}\n`);
  } finally {
    await Promise.allSettled([queue.close(), events.close()]);
  }
}

if (require.main === module) {
  main().catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  });
}
