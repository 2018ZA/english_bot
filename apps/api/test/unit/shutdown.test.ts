import { afterEach, describe, expect, it, vi } from 'vitest';
import { installShutdown } from '../../src/infra/shutdown';

const SIGNAL = 'SIGUSR2';

function setup(steps: { name: string; run: () => unknown }[], timeoutMs?: number) {
  const logger = { info: vi.fn(), error: vi.fn() };
  const exit = vi.fn();
  const shutdown = installShutdown({ logger, steps, exit, timeoutMs, signals: [SIGNAL] });
  return { logger, exit, shutdown };
}

describe('installShutdown', () => {
  afterEach(() => {
    process.removeAllListeners(SIGNAL);
    vi.useRealTimers();
  });

  it('runs steps strictly in order and exits with 0', async () => {
    const order: string[] = [];
    const { exit, shutdown } = setup([
      { name: 'a', run: async () => order.push('a') },
      { name: 'b', run: () => order.push('b') },
    ]);
    await shutdown();
    expect(order).toEqual(['a', 'b']);
    expect(exit).toHaveBeenCalledWith(0);
  });

  it('continues after a failing step and exits with 1', async () => {
    const after = vi.fn();
    const { exit, logger, shutdown } = setup([
      { name: 'broken', run: () => Promise.reject(new Error('boom')) },
      { name: 'after', run: after },
    ]);
    await shutdown();
    expect(after).toHaveBeenCalled();
    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ step: 'broken' }),
      expect.any(String),
    );
    expect(exit).toHaveBeenCalledWith(1);
  });

  it('runs once even if the signal repeats', async () => {
    const step = vi.fn();
    const { shutdown } = setup([{ name: 'x', run: step }]);
    await Promise.all([shutdown('SIGTERM'), shutdown('SIGINT')]);
    expect(step).toHaveBeenCalledTimes(1);
  });

  it('reacts to the signal', async () => {
    const step = vi.fn();
    const { exit } = setup([{ name: 'x', run: step }]);
    process.emit(SIGNAL, SIGNAL);
    await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(0));
    expect(step).toHaveBeenCalled();
  });

  it('forces exit when steps hang', async () => {
    vi.useFakeTimers();
    const { exit, shutdown } = setup([{ name: 'hang', run: () => new Promise(() => {}) }], 1000);
    void shutdown();
    await vi.advanceTimersByTimeAsync(1000);
    expect(exit).toHaveBeenCalledWith(1);
  });
});
