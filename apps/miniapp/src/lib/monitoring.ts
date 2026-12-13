/**
 * Sentry подключается только при заданном VITE_SENTRY_DSN и загружается отдельным чанком,
 * чтобы не увеличивать бандл первого экрана. В события попадает только внутренний user_id.
 */
export function initMonitoring(): void {
  const dsn = import.meta.env.VITE_SENTRY_DSN as string | undefined;
  if (!dsn) return;
  void import('./sentry').then((m) => m.init(dsn)).catch(() => undefined);
}
