import { type ReactNode, useEffect, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../i18n';

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ');
}

export function Card({
  title,
  actions,
  children,
  className,
}: {
  title?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cx('min-w-0 rounded-card border border-line bg-panel p-4', className)}>
      {(title || actions) && (
        <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {title && <h2 className="text-base font-semibold">{title}</h2>}
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

export function Button({
  children,
  onClick,
  variant = 'secondary',
  disabled,
  type = 'button',
  testId,
  title,
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  disabled?: boolean;
  type?: 'button' | 'submit';
  testId?: string;
  title?: string;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      data-testid={testId}
      title={title}
      className={cx(
        'min-h-tap rounded-md px-3 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        variant === 'primary' && 'bg-brand text-white hover:bg-brand/90',
        variant === 'secondary' && 'border border-line bg-panel hover:bg-bg',
        variant === 'danger' && 'bg-bad text-white hover:bg-bad/90',
        variant === 'ghost' && 'text-brand hover:underline',
      )}
    >
      {children}
    </button>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string; disabled?: boolean; title?: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="inline-flex flex-wrap rounded-md border border-line bg-bg p-0.5"
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          disabled={o.disabled}
          title={o.title}
          onClick={() => onChange(o.value)}
          className={cx(
            'min-h-[32px] rounded px-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-40',
            o.value === value ? 'bg-panel font-semibold shadow-sm' : 'text-muted',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Field({
  label,
  error,
  hint,
  children,
  htmlFor,
}: {
  label: string;
  error?: string | null;
  hint?: string;
  children: ReactNode;
  htmlFor?: string;
}) {
  return (
    <div className="space-y-1">
      <label htmlFor={htmlFor} className="block text-sm text-muted">
        {label}
      </label>
      {children}
      {error ? (
        <p
          className="text-sm text-bad"
          role="alert"
          data-testid={htmlFor ? `${htmlFor}-error` : undefined}
        >
          {error}
        </p>
      ) : (
        hint && <p className="text-xs text-muted">{hint}</p>
      )}
    </div>
  );
}

export const inputClass =
  'min-h-tap w-full rounded-md border border-line bg-panel px-3 text-sm outline-none focus:border-brand';

/** Состояние виджета: загрузка, ошибка, пусто — у каждого блока своё (ADM-02). */
export function QueryState({
  isPending,
  error,
  isEmpty,
  onRetry,
  children,
  height = 'h-48',
}: {
  isPending: boolean;
  error: unknown;
  isEmpty?: boolean;
  onRetry?: () => void;
  children: ReactNode;
  height?: string;
}) {
  const { t } = useTranslation();
  if (isPending)
    return (
      <div
        className={cx('animate-pulse rounded-md bg-bg', height)}
        aria-busy="true"
        aria-label={t('common.loading')}
      />
    );
  if (error) {
    return (
      <div
        className={cx('flex flex-col items-center justify-center gap-2 text-center', height)}
        role="alert"
      >
        <p className="text-sm text-bad">{errorMessage(error)}</p>
        {onRetry && <Button onClick={onRetry}>{t('common.retry')}</Button>}
      </div>
    );
  }
  if (isEmpty)
    return (
      <p className={cx('flex items-center justify-center text-sm text-muted', height)}>
        {t('common.empty')}
      </p>
    );
  return <>{children}</>;
}

/** Таблица с горизонтальной прокруткой: страница не скроллится вбок на 360 px (ADM-02). */
export function TableScroll({ children }: { children: ReactNode }) {
  return <div className="-mx-4 overflow-x-auto px-4">{children}</div>;
}

export function Modal({
  open,
  title,
  children,
  onClose,
}: {
  open: boolean;
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="w-full max-w-md rounded-card bg-panel p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="mb-3 text-lg font-semibold">{title}</h2>
        {children}
      </div>
    </div>
  );
}

// --- Тосты -----------------------------------------------------------------------------------

let toastText: string | null = null;
const toastListeners = new Set<() => void>();
let toastTimer: ReturnType<typeof setTimeout> | null = null;

export function toast(text: string): void {
  toastText = text;
  toastListeners.forEach((l) => l());
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastText = null;
    toastListeners.forEach((l) => l());
  }, 3000);
}

export function Toaster() {
  const text = useSyncExternalStore(
    (l) => {
      toastListeners.add(l);
      return () => toastListeners.delete(l);
    },
    () => toastText,
  );
  if (!text) return null;
  return (
    <div
      role="status"
      className="fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-md bg-text px-4 py-2 text-sm text-bg shadow-lg"
    >
      {text}
    </div>
  );
}

/** Подпись-подсказка с определением метрики (ADM-07). */
export function Hint({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="relative inline-block">
      <button
        type="button"
        aria-label={text}
        onClick={() => setOpen((v) => !v)}
        onBlur={() => setOpen(false)}
        className="ml-1 inline-flex h-5 w-5 items-center justify-center rounded-full border border-line text-xs text-muted"
      >
        ?
      </button>
      {open && (
        <span
          role="tooltip"
          className="absolute left-0 top-6 z-20 w-64 rounded-md bg-text p-2 text-xs text-bg shadow-lg"
        >
          {text}
        </span>
      )}
    </span>
  );
}
