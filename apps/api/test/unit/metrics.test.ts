import { describe, expect, it } from 'vitest';
import { Metrics } from '../../src/infra/metrics';

describe('Metrics.trackQueues', () => {
  it('exposes BullMQ job counts per queue and state on every scrape', async () => {
    const metrics = new Metrics(false);
    let failed = 2;
    metrics.trackQueues([
      { name: 'jobs', getJobCounts: async () => ({ waiting: 3, active: 1, failed }) },
      { name: 'tts', getJobCounts: async () => ({}) },
    ]);

    let text = await metrics.registry.metrics();
    expect(text).toContain('bullmq_queue_jobs{queue="jobs",state="waiting"} 3');
    expect(text).toContain('bullmq_queue_jobs{queue="jobs",state="failed"} 2');
    expect(text).toContain('bullmq_queue_jobs{queue="tts",state="delayed"} 0');

    failed = 0;
    text = await metrics.registry.metrics();
    expect(text).toContain('bullmq_queue_jobs{queue="jobs",state="failed"} 0');
  });
});

describe('Metrics.trackJobState', () => {
  const db = (reconcile: { failed: string | null }[]) => ({
    async query<R>(sql: string) {
      if (sql.includes("name = 'analytics_reconcile'")) return { rows: reconcile as R[] };
      return {
        rows: [
          { name: 'aggregate_hourly', at: 1_760_000_000 },
          { name: 'analytics_reconcile', at: 1_759_000_000 },
        ] as R[],
      };
    },
  });

  it('отдаёт время последнего успеха задач и итог сверки аналитики из job_state', async () => {
    const metrics = new Metrics(false);
    const rows = [{ failed: '4' }];
    metrics.trackJobState(db(rows), { reconcile: true });
    const text = await metrics.registry.metrics();
    expect(text).toContain(
      'job_last_success_timestamp_seconds{job_name="aggregate_hourly"} 1760000000',
    );
    expect(text).toContain(
      'job_last_success_timestamp_seconds{job_name="analytics_reconcile"} 1759000000',
    );
    expect(text).toMatch(/^analytics_reconciliation_failed_checks 4$/m);
  });

  it('без включённой сверки её метрики не публикуются', async () => {
    const metrics = new Metrics(false);
    metrics.trackJobState(db([{ failed: '4' }]), { reconcile: false });
    const text = await metrics.registry.metrics();
    expect(text).toContain('job_name="aggregate_hourly"');
    expect(text).not.toContain('analytics_reconcile');
    expect(text).not.toContain('analytics_reconciliation_failed_checks');
  });
});
