import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { ApiError } from '../api/client';
import ru from './ru.json';

/** Все тексты интерфейса — в ru.json (FE-02). */
void i18next.use(initReactI18next).init({
  lng: 'ru',
  fallbackLng: 'ru',
  resources: { ru: { translation: ru } },
  interpolation: { escapeValue: false },
  returnNull: false,
  showSupportNotice: false,
});

export const i18n = i18next;

/** Локализованное сообщение по коду ошибки API. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    const key = `errors.${error.code}`;
    return i18next.exists(key) ? i18next.t(key) : i18next.t('errors.default');
  }
  return i18next.t('errors.default');
}
