import { vi } from 'vitest';

/** Подмена api/instance: тесты задают ответы по методу и пути. */
export const apiMock = {
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  delete: vi.fn(),
  beacon: vi.fn(),
};

export const trackerMock = {
  screen: vi.fn(),
  start: vi.fn(() => () => undefined),
  setVisible: vi.fn(),
};

export function resetApiMock() {
  for (const fn of Object.values(apiMock)) fn.mockReset();
  trackerMock.screen.mockReset();
}
