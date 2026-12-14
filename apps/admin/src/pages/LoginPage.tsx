import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { type AdminSession, type WidgetUser, loginWithWidget, telegramInitData } from '../api/auth';
import { errorMessage } from '../i18n';

declare global {
  interface Window {
    onTelegramAuth?: (user: WidgetUser) => void;
  }
}

/** Вход через Telegram Login Widget (ADM-01). Домен админки должен быть задан в BotFather (/setdomain). */
export function LoginPage({
  error,
  onLogin,
}: {
  error?: string;
  onLogin: (s: AdminSession) => void;
}) {
  const { t } = useTranslation();
  const holder = useRef<HTMLDivElement>(null);
  const [failure, setFailure] = useState<string | null>(error ?? null);
  const bot = import.meta.env.VITE_BOT_USERNAME;
  const inTelegram = telegramInitData() !== null;

  useEffect(() => {
    if (!bot || inTelegram || !holder.current) return;
    window.onTelegramAuth = (user) => {
      loginWithWidget(user).then(onLogin, (e: unknown) =>
        setFailure(t('login.failed', { message: errorMessage(e) })),
      );
    };
    const script = document.createElement('script');
    script.src = 'https://telegram.org/js/telegram-widget.js?22';
    script.async = true;
    script.setAttribute('data-telegram-login', bot);
    script.setAttribute('data-size', 'large');
    script.setAttribute('data-userpic', 'false');
    script.setAttribute('data-onauth', 'onTelegramAuth(user)');
    holder.current.appendChild(script);
    const node = holder.current;
    return () => {
      node.innerHTML = '';
      delete window.onTelegramAuth;
    };
  }, [bot, inTelegram, onLogin, t]);

  return (
    <div
      className="mx-auto mt-16 max-w-md rounded-card border border-line bg-panel p-6 text-center"
      data-testid="login"
    >
      <h1 className="mb-2 text-xl font-semibold">{t('login.title')}</h1>
      <p className="mb-4 text-sm text-muted">{t('login.hint')}</p>
      {!bot && <p className="text-sm text-bad">{t('login.no_bot')}</p>}
      <div ref={holder} className="flex justify-center" />
      {failure && (
        <p className="mt-4 text-sm text-bad" role="alert">
          {failure}
        </p>
      )}
    </div>
  );
}
