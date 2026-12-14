import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { ApiError } from '../api/client';
import ru from './ru.json';

void i18next.use(initReactI18next).init({
  lng: 'ru',
  fallbackLng: 'ru',
  resources: { ru: { translation: ru } },
  interpolation: { escapeValue: false },
  returnNull: false,
  showSupportNotice: false,
});

export const i18n = i18next;

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    const key = `errors.${error.code}`;
    if (i18next.exists(key)) return i18next.t(key);
    return error.message || i18next.t('errors.default');
  }
  return i18next.t('errors.default');
}
