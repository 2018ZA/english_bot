import type { Logger } from './logger';

export interface ShutdownOptions {
  logger: Pick<Logger, 'info' | 'error'>;
  /** Шаги остановки по порядку: сначала перестаём принимать работу, потом закрываем ресурсы. */
  steps: { name: string; run: () => Promise<unknown> | unknown }[];
  /** Сколько ждать шаги, прежде чем выйти принудительно (меньше stop_grace_period Docker). */
  timeoutMs?: number;
  exit?: (code: number) => void;
  signals?: NodeJS.Signals[];
}

/**
 * Корректная остановка процесса по SIGTERM/SIGINT. Встроенный механизм Nest
 * (`enableShutdownHooks`) после закрытия повторно шлёт процессу сигнал, а node как PID 1
 * в контейнере такой сигнал игнорирует — процесс висел до SIGKILL. Здесь шаги выполняются
 * строго по порядку и процесс завершается явно.
 */
export function installShutdown(options: ShutdownOptions): (signal?: string) => Promise<void> {
  const { logger, steps, timeoutMs = 25_000, exit = (code) => process.exit(code) } = options;
  let running: Promise<void> | null = null;

  const shutdown = (signal = 'manual'): Promise<void> => {
    running ??= (async () => {
      logger.info({ signal }, 'остановка процесса');
      const timer = setTimeout(() => {
        logger.error({ timeout_ms: timeoutMs }, 'остановка не уложилась в срок, выход');
        exit(1);
      }, timeoutMs);
      timer.unref();
      let code = 0;
      for (const step of steps) {
        try {
          await step.run();
        } catch (err) {
          code = 1;
          logger.error({ err, step: step.name }, 'ошибка при остановке');
        }
      }
      clearTimeout(timer);
      logger.info({ code }, 'процесс остановлен');
      exit(code);
    })();
    return running;
  };

  for (const signal of options.signals ?? ['SIGTERM', 'SIGINT']) {
    process.once(signal, () => void shutdown(signal));
  }
  return shutdown;
}
