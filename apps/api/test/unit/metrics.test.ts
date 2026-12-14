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
