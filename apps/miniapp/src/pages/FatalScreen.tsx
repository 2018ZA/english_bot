import { useTranslation } from 'react-i18next';
import type { FatalScreen } from '../store/app';
import { closeApp, openLink } from '../telegram/webapp';

const BOT_URL = `https://t.me/${(import.meta.env.VITE_BOT_USERNAME as string | undefined) ?? ''}`;

/** Экраны вместо приложения: вне Telegram, устаревшая сессия, блокировка, нет сети (FE-01, FE-03). */
export function FatalScreenView({ screen, onRetry }: { screen: FatalScreen; onRetry: () => void }) {
  const { t } = useTranslation();
  const action =
    screen === 'outside'
      ? { label: t('fatal.outside_link'), run: () => openLink(BOT_URL) }
      : screen === 'restart' || screen === 'blocked'
        ? { label: t('common.close'), run: closeApp }
        : { label: t('common.retry'), run: onRetry };
  return (
    <main
      role="alert"
      data-testid={`fatal-${screen}`}
      className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-4 p-6 text-center"
    >
      <h1 className="text-title font-bold">{t(`fatal.${screen}_title`)}</h1>
      <p className="text-hint">{t(`fatal.${screen}_text`)}</p>
      <button
        type="button"
        onClick={action.run}
        className="min-h-tap rounded-btn bg-button px-6 text-button-text"
      >
        {action.label}
      </button>
    </main>
  );
}
