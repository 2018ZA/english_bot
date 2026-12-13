// Отдельный модуль: импортируется динамически из monitoring.ts.
export async function init(dsn: string): Promise<void> {
  const Sentry = await import('@sentry/browser');
  Sentry.init({
    dsn,
    release: import.meta.env.VITE_APP_VERSION as string | undefined,
    sendDefaultPii: false,
    // initData и токены не должны попадать в отчёты.
    beforeSend(event) {
      if (event.request?.headers) delete event.request.headers.Authorization;
      return event;
    },
  });
}
