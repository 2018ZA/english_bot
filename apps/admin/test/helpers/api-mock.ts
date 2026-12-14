import { vi } from 'vitest';

/** Подмена api: без импортов из src, чтобы фабрика vi.mock не попадала в цикл импортов. */
export const apiMock = {
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  upload: vi.fn(),
  download: vi.fn(),
  setToken: vi.fn(),
  onUnauthorized: vi.fn(() => () => undefined),
  authenticated: false,
};
