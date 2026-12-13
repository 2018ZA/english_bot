import { createHmac, timingSafeEqual } from 'node:crypto';

/** Максимальный возраст initData и данных Login Widget (ТЗ 7.2). */
export const INIT_DATA_MAX_AGE_S = 24 * 60 * 60;

export interface VerifiedInitData {
  telegramId: number;
  authDate: number;
  startParam: string | null;
}

export type InitDataResult =
  { ok: true; data: VerifiedInitData } | { ok: false; reason: 'invalid' | 'expired' };

/**
 * Проверка подписи initData Telegram Mini App (ТЗ 7.2):
 * secret_key = HMAC_SHA256(key="WebAppData", msg=bot_token);
 * hash = hex(HMAC_SHA256(key=secret_key, msg=data_check_string)).
 * Из данных используются только user.id и start_param — имя, username, фото и язык игнорируются.
 */
export function verifyInitData(
  raw: string,
  botToken: string,
  now: Date,
  maxAgeS = INIT_DATA_MAX_AGE_S,
): InitDataResult {
  if (!raw || raw.length > 8192) return { ok: false, reason: 'invalid' };
  const params = new URLSearchParams(raw);
  const hash = params.get('hash');
  if (!hash || !/^[0-9a-f]{64}$/.test(hash)) return { ok: false, reason: 'invalid' };
  params.delete('hash');

  const expected = signDataCheckString(dataCheckString(params), webAppSecret(botToken));
  if (!safeEqualHex(hash, expected)) return { ok: false, reason: 'invalid' };

  const authDate = Number(params.get('auth_date'));
  if (!Number.isInteger(authDate) || authDate <= 0) return { ok: false, reason: 'invalid' };
  if (now.getTime() / 1000 - authDate > maxAgeS) return { ok: false, reason: 'expired' };

  let telegramId: unknown;
  try {
    telegramId = (JSON.parse(params.get('user') ?? 'null') as { id?: unknown } | null)?.id;
  } catch {
    return { ok: false, reason: 'invalid' };
  }
  if (typeof telegramId !== 'number' || !Number.isSafeInteger(telegramId) || telegramId <= 0) {
    return { ok: false, reason: 'invalid' };
  }
  return { ok: true, data: { telegramId, authDate, startParam: params.get('start_param') } };
}

/** Подписывает initData — для режима разработки, e2e-тестов и генератора тестовых данных. */
export function signInitData(fields: Record<string, string>, botToken: string): string {
  const params = new URLSearchParams(fields);
  params.delete('hash');
  params.set('hash', signDataCheckString(dataCheckString(params), webAppSecret(botToken)));
  return params.toString();
}

export function dataCheckString(params: URLSearchParams): string {
  return [...params.entries()]
    .filter(([k]) => k !== 'hash')
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');
}

function webAppSecret(botToken: string): Buffer {
  return createHmac('sha256', 'WebAppData').update(botToken).digest();
}

export function signDataCheckString(dcs: string, secret: Buffer): string {
  return createHmac('sha256', secret).update(dcs).digest('hex');
}

/** Сравнение, устойчивое к атакам по времени. */
export function safeEqualHex(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'hex');
  const bb = Buffer.from(b, 'hex');
  return ba.length === bb.length && ba.length > 0 && timingSafeEqual(ba, bb);
}
