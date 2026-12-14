/**
 * Тонкая обёртка над window.Telegram.WebApp (FE-02). Перед вызовом метода проверяется,
 * поддерживает ли его версия клиента; неподдерживаемая функция молча пропускается.
 * Данные initDataUnsafe не используются для логики и не отображаются (FE-03).
 */

type Haptic = 'success' | 'error' | 'warning';
type Impact = 'light' | 'medium' | 'heavy' | 'rigid' | 'soft';

interface BottomButton {
  setText(text: string): BottomButton;
  show(): BottomButton;
  hide(): BottomButton;
  enable(): BottomButton;
  disable(): BottomButton;
  showProgress(leaveActive?: boolean): BottomButton;
  hideProgress(): BottomButton;
  onClick(cb: () => void): BottomButton;
  offClick(cb: () => void): BottomButton;
  isVisible: boolean;
}

interface SimpleButton {
  show(): void;
  hide(): void;
  onClick(cb: () => void): void;
  offClick(cb: () => void): void;
}

interface Insets {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export interface TelegramWebApp {
  initData: string;
  version: string;
  platform: string;
  colorScheme: 'light' | 'dark';
  safeAreaInset?: Insets;
  contentSafeAreaInset?: Insets;
  isVersionAtLeast(version: string): boolean;
  ready(): void;
  expand(): void;
  close(): void;
  openLink(url: string): void;
  openTelegramLink(url: string): void;
  showConfirm(message: string, cb: (ok: boolean) => void): void;
  enableClosingConfirmation(): void;
  disableClosingConfirmation(): void;
  onEvent(event: string, cb: () => void): void;
  offEvent(event: string, cb: () => void): void;
  MainButton: BottomButton;
  BackButton: SimpleButton;
  HapticFeedback: {
    notificationOccurred(type: Haptic): void;
    impactOccurred(style: Impact): void;
    selectionChanged(): void;
  };
  CloudStorage: {
    setItem(key: string, value: string, cb?: (err: string | null, ok?: boolean) => void): void;
    getItem(key: string, cb: (err: string | null, value?: string) => void): void;
    removeItem(key: string, cb?: (err: string | null, ok?: boolean) => void): void;
  };
}

declare global {
  interface Window {
    Telegram?: { WebApp?: TelegramWebApp };
  }
}

/** Минимальные версии Bot API для методов (core.telegram.org/bots/webapps). */
const MIN_VERSION = {
  BackButton: '6.1',
  HapticFeedback: '6.1',
  showConfirm: '6.2',
  closingConfirmation: '6.2',
  CloudStorage: '6.9',
  safeArea: '8.0',
} as const;

export function webApp(): TelegramWebApp | null {
  const app = typeof window === 'undefined' ? undefined : window.Telegram?.WebApp;
  return app && app.initData ? app : null;
}

/**
 * Открыто ли приложение внутри клиента Telegram. Вне его (ссылка dev:link в браузере)
 * telegram-web-app.js всё равно создаёт MainButton, но платформа — `unknown` и кнопка не видна.
 */
export function insideTelegram(): boolean {
  const app = webApp();
  return Boolean(app && app.platform && app.platform !== 'unknown');
}

export function supports(feature: keyof typeof MIN_VERSION): boolean {
  const app = webApp();
  return Boolean(app?.isVersionAtLeast?.(MIN_VERSION[feature]));
}

export function initData(): string | null {
  return webApp()?.initData || null;
}

/** Платформа клиента для POST /auth: значения вне списка сервер приводит к unknown. */
export function platform(): string {
  const p = webApp()?.platform ?? 'unknown';
  if (p === 'ios' || p === 'android') return p;
  if (p === 'tdesktop' || p === 'macos' || p === 'unigram') return 'desktop';
  if (p.startsWith('web')) return 'web';
  return 'unknown';
}

/** Инициализация при старте: ready, expand, тема и отступы безопасных зон. */
export function initTelegram(): boolean {
  const app = webApp();
  if (!app) return false;
  app.ready();
  app.expand();
  applyTheme();
  applySafeArea();
  app.onEvent('themeChanged', applyTheme);
  if (supports('safeArea')) {
    app.onEvent('safeAreaChanged', applySafeArea);
    app.onEvent('contentSafeAreaChanged', applySafeArea);
  }
  return true;
}

/** Цвета themeParams приходят в CSS-переменных --tg-theme-*; здесь — только класс тёмной темы. */
export function applyTheme(): void {
  const dark = webApp()?.colorScheme === 'dark';
  document.documentElement.classList.toggle('dark', dark);
}

export function applySafeArea(): void {
  const app = webApp();
  const root = document.documentElement.style;
  const sa = app?.safeAreaInset;
  const ca = app?.contentSafeAreaInset;
  root.setProperty('--safe-top', `${(sa?.top ?? 0) + (ca?.top ?? 0)}px`);
  root.setProperty('--safe-bottom', `${(sa?.bottom ?? 0) + (ca?.bottom ?? 0)}px`);
}

export function haptic(type: Haptic): void {
  if (supports('HapticFeedback')) webApp()?.HapticFeedback.notificationOccurred(type);
}

export function hapticSelect(): void {
  if (supports('HapticFeedback')) webApp()?.HapticFeedback.selectionChanged();
}

/** Подтверждение через нативный диалог Telegram; в старых клиентах — window.confirm. */
export function confirmDialog(message: string): Promise<boolean> {
  const app = webApp();
  if (app && supports('showConfirm'))
    return new Promise((resolve) => app.showConfirm(message, resolve));
  return Promise.resolve(window.confirm(message));
}

export function setClosingConfirmation(enabled: boolean): void {
  if (!supports('closingConfirmation')) return;
  const app = webApp();
  if (enabled) app?.enableClosingConfirmation();
  else app?.disableClosingConfirmation();
}

export function openLink(url: string): void {
  const app = webApp();
  if (app) app.openLink(url);
  else window.open(url, '_blank', 'noopener,noreferrer');
}

export function closeApp(): void {
  webApp()?.close();
}

/** Ключи CloudStorage приложения: при удалении аккаунта очищаются все (FE-11). */
export const CLOUD_KEYS = { activeAttempt: 'active_attempt' } as const;

/** CloudStorage как Promise; без поддержки — тихий no-op (источник истины — сервер). */
export const cloudStorage = {
  get(key: string): Promise<string | null> {
    if (!supports('CloudStorage')) return Promise.resolve(null);
    return new Promise((resolve) =>
      webApp()?.CloudStorage.getItem(key, (err, value) => resolve(err ? null : value || null)),
    );
  },
  set(key: string, value: string): Promise<void> {
    if (!supports('CloudStorage')) return Promise.resolve();
    return new Promise((resolve) => webApp()?.CloudStorage.setItem(key, value, () => resolve()));
  },
  remove(key: string): Promise<void> {
    if (!supports('CloudStorage')) return Promise.resolve();
    return new Promise((resolve) => webApp()?.CloudStorage.removeItem(key, () => resolve()));
  },
  async clear(): Promise<void> {
    await Promise.all(Object.values(CLOUD_KEYS).map((key) => cloudStorage.remove(key)));
  },
};
