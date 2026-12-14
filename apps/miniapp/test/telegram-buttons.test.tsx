import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MainAction } from '../src/telegram/buttons';

function installWebApp(platform: string) {
  const button = {
    isVisible: false,
    setText: vi.fn(() => button),
    show: vi.fn(() => button),
    hide: vi.fn(() => button),
    enable: vi.fn(() => button),
    disable: vi.fn(() => button),
    showProgress: vi.fn(() => button),
    hideProgress: vi.fn(() => button),
    onClick: vi.fn(() => button),
    offClick: vi.fn(() => button),
  };
  (window as unknown as { Telegram: unknown }).Telegram = {
    WebApp: { initData: 'query_id=x', platform, version: '7.0', MainButton: button },
  };
  return button;
}

afterEach(() => {
  delete (window as unknown as { Telegram?: unknown }).Telegram;
});

describe('MainAction (FE-02)', () => {
  it('в клиенте Telegram использует нативную MainButton', () => {
    const native = installWebApp('ios');
    render(<MainAction text="Далее" onClick={() => undefined} />);
    expect(native.setText).toHaveBeenCalledWith('Далее');
    expect(native.show).toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Далее' })).toBeNull();
  });

  it('вне Telegram (platform unknown) рисует кнопку на странице, хотя MainButton существует', () => {
    const native = installWebApp('unknown');
    render(<MainAction text="Далее" onClick={() => undefined} />);
    expect(screen.getByRole('button', { name: 'Далее' })).toBeTruthy();
    expect(native.show).not.toHaveBeenCalled();
  });
});
