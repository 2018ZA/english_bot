import { createHash } from 'node:crypto';
import { INIT_DATA_MAX_AGE_S, safeEqualHex, signDataCheckString } from './init-data';

export type LoginWidgetResult =
  { ok: true; telegramId: number } | { ok: false; reason: 'invalid' | 'expired' };

/**
 * Проверка данных Telegram Login Widget (ADM-01): secret = SHA256(bot_token),
 * hash = HMAC_SHA256(secret, data_check_string), поля по алфавиту кроме hash.
 * Имя, username и фото участвуют только в подписи и не сохраняются (ТЗ 10.1).
 */
export function verifyLoginWidget(
  data: Record<string, string | number | undefined>,
  botToken: string,
  now: Date,
  maxAgeS = INIT_DATA_MAX_AGE_S,
): LoginWidgetResult {
  const { hash, ...fields } = data;
  if (typeof hash !== 'string') return { ok: false, reason: 'invalid' };
  const dcs = Object.keys(fields)
    .filter((k) => fields[k] !== undefined)
    .sort()
    .map((k) => `${k}=${String(fields[k])}`)
    .join('\n');
  const secret = createHash('sha256').update(botToken).digest();
  if (!safeEqualHex(hash, signDataCheckString(dcs, secret)))
    return { ok: false, reason: 'invalid' };
  const authDate = Number(fields.auth_date);
  if (!Number.isInteger(authDate)) return { ok: false, reason: 'invalid' };
  if (now.getTime() / 1000 - authDate > maxAgeS) return { ok: false, reason: 'expired' };
  return { ok: true, telegramId: Number(fields.id) };
}

/** Подписывает данные виджета (для тестов). */
export function signLoginWidget(
  fields: Record<string, string | number>,
  botToken: string,
): Record<string, string | number> {
  const dcs = Object.keys(fields)
    .sort()
    .map((k) => `${k}=${String(fields[k])}`)
    .join('\n');
  const secret = createHash('sha256').update(botToken).digest();
  return { ...fields, hash: signDataCheckString(dcs, secret) };
}
