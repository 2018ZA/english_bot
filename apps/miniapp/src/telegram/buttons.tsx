import { useEffect, useRef } from 'react';
import { insideTelegram, supports, webApp } from './webapp';

interface MainActionProps {
  text: string;
  onClick: () => void;
  disabled?: boolean;
  loading?: boolean;
  /** Деструктивные и второстепенные действия рисуются обычными кнопками, не MainButton. */
  hidden?: boolean;
}

function nativeMainButton() {
  // Вне Telegram объект MainButton есть, но кнопка не рисуется: нужна кнопка на странице.
  if (!insideTelegram()) return null;
  return webApp()?.MainButton ?? null;
}

/**
 * Главное действие экрана (FE-02): нативная MainButton Telegram, а если её нет
 * (вне Telegram, e2e-тесты) — закреплённая кнопка внизу экрана.
 */
export function MainAction({
  text,
  onClick,
  disabled = false,
  loading = false,
  hidden = false,
}: MainActionProps) {
  const handler = useRef(onClick);
  handler.current = onClick;
  const native = nativeMainButton();

  useEffect(() => {
    if (!native) return;
    const listener = () => handler.current();
    native.onClick(listener);
    return () => {
      native.offClick(listener);
      native.hide();
    };
  }, [native]);

  useEffect(() => {
    if (!native) return;
    if (hidden) {
      native.hide();
      return;
    }
    native.setText(text).show();
    if (disabled) native.disable();
    else native.enable();
    if (loading) native.showProgress(false);
    else native.hideProgress();
  }, [native, text, disabled, loading, hidden]);

  if (native || hidden) return null;
  return (
    // Над нижней навигацией, если она есть (--tabbar-h выставляет TabBar), иначе у края экрана.
    <div className="fixed inset-x-0 bottom-[var(--tabbar-h,0px)] z-30 bg-bg/95 px-4 pt-2 pb-[calc(var(--tabbar-safe,var(--safe-bottom,0px))+12px)] backdrop-blur">
      <button
        type="button"
        data-testid="main-action"
        className="min-h-tap w-full rounded-btn bg-button px-4 text-base font-semibold text-button-text transition-opacity duration-fast disabled:opacity-50"
        disabled={disabled || loading}
        onClick={() => handler.current()}
      >
        {text}
      </button>
    </div>
  );
}

/** Нужен ли отступ под DOM-кнопку внизу экрана. */
export function hasNativeMainButton(): boolean {
  return nativeMainButton() !== null;
}

/** Системная кнопка «Назад» на вложенных экранах (FE-02). */
export function useBackButton(onBack: (() => void) | null): void {
  const handler = useRef(onBack);
  handler.current = onBack;
  const enabled = onBack !== null;
  useEffect(() => {
    if (!enabled || !supports('BackButton')) return;
    const app = webApp();
    if (!app) return;
    const listener = () => handler.current?.();
    app.BackButton.onClick(listener);
    app.BackButton.show();
    return () => {
      app.BackButton.offClick(listener);
      app.BackButton.hide();
    };
  }, [enabled]);
}

/** Есть ли нативная «Назад»: иначе экраны показывают свою стрелку в заголовке. */
export function hasNativeBack(): boolean {
  return supports('BackButton');
}
