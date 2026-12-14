#!/usr/bin/env node
// Только для разработки: подписывает initData ключом DEV_BOT_TOKEN (сервер принимает такую
// подпись при AUTH_DEV_MODE=true) и печатает ссылку, по которой Mini App открывается
// в обычном браузере: telegram-web-app.js читает initData из `#tgWebAppData=...`.
//
//   pnpm dev:link                       → пользователь 100001
//   pnpm dev:link --admin               → админка (dev-сервер на 5174)
//   pnpm dev:link --id 42 --name Ann --start ref_promo --url http://localhost:5173/
import { createHmac } from 'node:crypto';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    id: { type: 'string', default: '100001' },
    name: { type: 'string', default: 'Dev' },
    lang: { type: 'string', default: 'ru' },
    start: { type: 'string' },
    url: { type: 'string' },
    admin: { type: 'boolean', default: false },
  },
});

const token = process.env.DEV_BOT_TOKEN;
if (!token) {
  console.error('Задайте DEV_BOT_TOKEN в .env (любая строка вида 123:abc) и AUTH_DEV_MODE=true');
  process.exit(1);
}

const params = new URLSearchParams({
  auth_date: String(Math.floor(Date.now() / 1000)),
  query_id: `dev-${Date.now()}`,
  user: JSON.stringify({
    id: Number(values.id),
    first_name: values.name,
    language_code: values.lang,
  }),
});
if (values.start) params.set('start_param', values.start);

// Подпись Telegram: HMAC-SHA256 от отсортированных пар `ключ=значение` с ключом
// HMAC-SHA256("WebAppData", token).
const checkString = [...params.entries()]
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([k, v]) => `${k}=${v}`)
  .join('\n');
const secret = createHmac('sha256', 'WebAppData').update(token).digest();
params.set('hash', createHmac('sha256', secret).update(checkString).digest('hex'));

const base =
  values.url ?? (values.admin ? 'http://localhost:5174/admin/' : 'http://localhost:5173/');
const hash = new URLSearchParams({
  tgWebAppData: params.toString(),
  tgWebAppVersion: '8.0',
  tgWebAppPlatform: 'tdesktop',
  tgWebAppThemeParams: JSON.stringify({ bg_color: '#ffffff', text_color: '#000000' }),
});
console.log(`${base}#${hash.toString()}`);
console.log(`\ninitData действителен 24 часа. Пользователь ${values.id}.`);
if (values.admin) console.log('Роль admin выдаётся, если id есть в ADMIN_TELEGRAM_IDS.');
