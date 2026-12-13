import { type ReactNode, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { create } from 'zustand';
import { hasNativeBack, hasNativeMainButton, useBackButton } from '../telegram/buttons';

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ');
}

/** Экран: отступы безопасной зоны, место под нижние кнопки, «Назад» для вложенных экранов. */
export function Page({
  title,
  back,
  children,
  bottomSpace = false,
  tabbed = false,
}: {
  title?: string;
  back?: boolean | (() => void);
  children: ReactNode;
  /** Резерв под DOM-кнопку главного действия, если нативной MainButton нет. */
  bottomSpace?: boolean;
  tabbed?: boolean;
}) {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const onBack = back ? (typeof back === 'function' ? back : () => navigate(-1)) : null;
  useBackButton(onBack);
  const extra = (bottomSpace && !hasNativeMainButton() ? 80 : 0) + (tabbed ? 72 : 0);
  return (
    <main
      className="mx-auto min-h-screen w-full max-w-xl px-4 pt-[calc(var(--safe-top,0px)+12px)]"
      style={{ paddingBottom: `calc(var(--safe-bottom, 0px) + ${16 + extra}px)` }}
    >
      {(title || (onBack && !hasNativeBack())) && (
        <header className="mb-4 flex min-h-tap items-center gap-2">
          {onBack && !hasNativeBack() && (
            <button
              type="button"
              onClick={onBack}
              aria-label={t('common.back')}
              className="min-h-tap min-w-tap rounded-btn text-link"
            >
              ←
            </button>
          )}
          {title && <h1 className="text-title font-bold">{title}</h1>}
        </header>
      )}
      {children}
    </main>
  );
}

export function Card({
  children,
  className,
  onClick,
  testId,
}: {
  children: ReactNode;
  className?: string;
  onClick?: () => void;
  testId?: string;
}) {
  const base = 'block w-full rounded-card bg-bg-secondary p-4 text-left';
  if (onClick) {
    return (
      <button
        type="button"
        data-testid={testId}
        onClick={onClick}
        className={cx(
          base,
          'min-h-tap transition-transform duration-fast active:scale-[0.99]',
          className,
        )}
      >
        {children}
      </button>
    );
  }
  return (
    <section data-testid={testId} className={cx(base, className)}>
      {children}
    </section>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={cx('animate-pulse rounded-card bg-bg-secondary', className ?? 'h-20')}
    />
  );
}

export function SkeletonList({ count = 4 }: { count?: number }) {
  return (
    <div className="space-y-3" role="status" aria-busy="true">
      {Array.from({ length: count }, (_, i) => (
        <Skeleton key={i} />
      ))}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { t } = useTranslation();
  return (
    <div role="alert" className="flex flex-col items-center gap-3 py-10 text-center">
      <p className="text-hint">{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="min-h-tap rounded-btn bg-button px-5 text-button-text"
        >
          {t('common.retry')}
        </button>
      )}
    </div>
  );
}

export function EmptyState({ text }: { text: string }) {
  return <p className="py-10 text-center text-hint">{text}</p>;
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div role="tablist" className="mb-4 flex rounded-btn bg-bg-secondary p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={o.value === value}
          onClick={() => onChange(o.value)}
          className={cx(
            'min-h-tap flex-1 rounded-btn px-2 text-base transition-colors duration-fast',
            o.value === value ? 'bg-bg font-semibold shadow-sm' : 'text-hint',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Chip({
  active,
  children,
  onClick,
}: {
  active: boolean;
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cx(
        'min-h-tap shrink-0 rounded-full px-4',
        active ? 'bg-button text-button-text' : 'bg-bg-secondary',
      )}
    >
      {children}
    </button>
  );
}

export function ProgressBar({
  value,
  max,
  className,
}: {
  value: number;
  max: number;
  className?: string;
}) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div
      role="progressbar"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      className={cx('h-2 w-full overflow-hidden rounded-full bg-bg-secondary', className)}
    >
      <div
        className="h-full rounded-full bg-brand transition-[width] duration-base"
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

/** Кольцо дневной цели. */
export function ProgressRing({
  value,
  max,
  size = 88,
  children,
}: {
  value: number;
  max: number;
  size?: number;
  children?: ReactNode;
}) {
  const stroke = 8;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const ratio = max > 0 ? Math.min(1, value / max) : 0;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          className="stroke-bg"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - ratio)}
          className={cx(
            'transition-[stroke-dashoffset] duration-base',
            ratio >= 1 ? 'stroke-success' : 'stroke-brand',
          )}
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center text-center text-sm font-semibold">
        {children}
      </div>
    </div>
  );
}

/**
 * Аватар по avatar_seed: симметричный узор 5×5 и цвет из seed. Своя реализация без
 * сторонних изображений — нет вопросов лицензии и сетевых запросов.
 */
export function Avatar({ seed, size = 40 }: { seed: string; size?: number }) {
  const n = parseInt(seed.slice(0, 6) || '0', 16) || 1;
  const hue = n % 360;
  const cells: { x: number; y: number }[] = [];
  let bits = n ^ (n >>> 7) ^ 0x5bd1e9;
  for (let y = 0; y < 5; y++) {
    for (let x = 0; x < 3; x++) {
      if (bits & 1) {
        cells.push({ x, y });
        if (x < 2) cells.push({ x: 4 - x, y });
      }
      bits = (bits >>> 1) | ((bits & 1) << 23);
    }
  }
  return (
    <svg width={size} height={size} viewBox="0 0 7 7" className="shrink-0 rounded-full" aria-hidden>
      <rect width="7" height="7" fill={`hsl(${hue} 70% 88%)`} />
      {cells.map((c) => (
        <rect
          key={`${c.x}-${c.y}`}
          x={c.x + 1}
          y={c.y + 1}
          width="1"
          height="1"
          fill={`hsl(${hue} 60% 42%)`}
        />
      ))}
    </svg>
  );
}

const audioCache = new Map<string, HTMLAudioElement>();

export function preloadAudio(url: string | null | undefined): void {
  if (!url || audioCache.has(url)) return;
  const audio = new Audio(url);
  audio.preload = 'auto';
  audioCache.set(url, audio);
}

export function playAudio(url: string | null | undefined): void {
  if (!url) return;
  preloadAudio(url);
  const audio = audioCache.get(url) as HTMLAudioElement;
  audio.currentTime = 0;
  void audio.play().catch(() => undefined);
}

export function AudioButton({
  url,
  autoPlay = false,
}: {
  url: string | null | undefined;
  autoPlay?: boolean;
}) {
  const { t } = useTranslation();
  useEffect(() => {
    if (autoPlay) playAudio(url);
  }, [url, autoPlay]);
  if (!url) return null;
  return (
    <button
      type="button"
      aria-label={t('common.listen')}
      onClick={(e) => {
        e.stopPropagation();
        playAudio(url);
      }}
      className="min-h-tap min-w-tap rounded-full bg-bg text-link"
    >
      🔊
    </button>
  );
}

interface ToastState {
  text: string | null;
  action?: { label: string; run: () => void };
  show(text: string, action?: { label: string; run: () => void }): void;
  hide(): void;
}

export const useToast = create<ToastState>((set) => ({
  text: null,
  show: (text, action) => set({ text, action }),
  hide: () => set({ text: null, action: undefined }),
}));

export function Toaster() {
  const { text, action, hide } = useToast();
  useEffect(() => {
    if (!text || action) return;
    const timer = setTimeout(hide, 2500);
    return () => clearTimeout(timer);
  }, [text, action, hide]);
  if (!text) return null;
  return (
    <div
      role="status"
      className="fixed inset-x-4 bottom-[calc(var(--safe-bottom,0px)+96px)] z-50 mx-auto flex max-w-md items-center gap-3 rounded-btn bg-text px-4 py-3 text-bg shadow-lg"
    >
      <span className="flex-1">{text}</span>
      {action && (
        <button
          type="button"
          className="min-h-tap font-semibold text-link"
          onClick={() => {
            action.run();
            hide();
          }}
        >
          {action.label}
        </button>
      )}
    </div>
  );
}
