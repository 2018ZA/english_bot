/**
 * Настройка бота через Bot API (INF-06): setWebhook, setChatMenuButton, setMyCommands,
 * затем getWebhookInfo для проверки. Токен никогда не выводится: в логах и ошибках он
 * заменяется на `<BOT_TOKEN>`.
 */

export const WEBHOOK_PATH = '/api/v1/telegram/webhook';
export const ALLOWED_UPDATES = ['message', 'my_chat_member'] as const;
const TOKEN_PATTERN = /^\d+:[A-Za-z0-9_-]{30,}$/;
const SECRET_PATTERN = /^[A-Za-z0-9_-]{16,256}$/;

export interface SetupConfig {
  token: string;
  miniAppUrl: string;
  webhookUrl: string;
  webhookSecret: string;
  menuText: string;
}

export interface ApiCall {
  method: string;
  body: Record<string, unknown>;
}

export interface SetupEnv {
  BOT_TOKEN?: string;
  MINIAPP_URL?: string;
  TELEGRAM_WEBHOOK_SECRET?: string;
}

/** Проверяет окружение и собирает конфигурацию. Ошибки — понятным списком, без значений. */
export function resolveConfig(
  env: SetupEnv,
  options: { webhookUrl?: string; menuText?: string } = {},
): { config?: SetupConfig; errors: string[] } {
  const errors: string[] = [];
  const token = env.BOT_TOKEN?.trim() ?? '';
  const secret = env.TELEGRAM_WEBHOOK_SECRET?.trim() ?? '';
  const miniAppUrl = (env.MINIAPP_URL?.trim() ?? '').replace(/\/+$/, '');

  if (!TOKEN_PATTERN.test(token)) errors.push('BOT_TOKEN не задан или не похож на токен BotFather');
  if (!SECRET_PATTERN.test(secret)) {
    errors.push('TELEGRAM_WEBHOOK_SECRET: 16–256 символов [A-Za-z0-9_-]');
  }
  if (!isHttps(miniAppUrl)) errors.push('MINIAPP_URL должен быть https://-адресом');
  const webhookUrl = options.webhookUrl ?? `${miniAppUrl}${WEBHOOK_PATH}`;
  // Производный адрес проверен вместе с MINIAPP_URL; отдельно — только заданный явно.
  if (options.webhookUrl !== undefined && !isHttps(webhookUrl)) {
    errors.push('Адрес webhook должен быть https://-адресом');
  }

  if (errors.length > 0) return { errors };
  return {
    config: {
      token,
      miniAppUrl,
      webhookUrl,
      webhookSecret: secret,
      menuText: options.menuText ?? 'Учиться',
    },
    errors,
  };
}

function isHttps(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

/** Вызовы Bot API по порядку. Повторный запуск безопасен: все методы идемпотентны. */
export function planCalls(config: SetupConfig): ApiCall[] {
  const commands = [{ command: 'start', description: 'Открыть приложение' }];
  return [
    {
      method: 'setWebhook',
      body: {
        url: config.webhookUrl,
        secret_token: config.webhookSecret,
        allowed_updates: [...ALLOWED_UPDATES],
        drop_pending_updates: false,
      },
    },
    {
      method: 'setChatMenuButton',
      body: {
        menu_button: {
          type: 'web_app',
          text: config.menuText,
          web_app: { url: config.miniAppUrl },
        },
      },
    },
    { method: 'setMyCommands', body: { commands } },
    { method: 'setMyCommands', body: { commands, language_code: 'ru' } },
  ];
}

/** Копия тела запроса для вывода: секрет webhook скрыт. */
export function redact(call: ApiCall): ApiCall {
  const body = { ...call.body };
  if ('secret_token' in body) body.secret_token = '<TELEGRAM_WEBHOOK_SECRET>';
  return { method: call.method, body };
}

export type Fetch = (url: string, init: RequestInit) => Promise<Response>;

interface BotApiResponse<T> {
  ok: boolean;
  result?: T;
  description?: string;
  error_code?: number;
}

export class BotApiError extends Error {}

export async function callBotApi<T>(
  fetchFn: Fetch,
  token: string,
  method: string,
  body: Record<string, unknown> = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetchFn(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    // Текст сетевой ошибки может содержать URL с токеном.
    const message =
      error instanceof Error ? error.message.replaceAll(token, '<BOT_TOKEN>') : 'ошибка сети';
    throw new BotApiError(`${method}: ${message}`);
  }
  const data = (await response.json().catch(() => ({ ok: false }))) as BotApiResponse<T>;
  if (!data.ok) {
    throw new BotApiError(
      `${method}: ${data.error_code ?? response.status} ${data.description ?? 'неизвестная ошибка'}`,
    );
  }
  return data.result as T;
}

export interface WebhookInfo {
  url: string;
  pending_update_count: number;
  last_error_message?: string;
  last_error_date?: number;
  allowed_updates?: string[];
}

/** Расхождения getWebhookInfo с ожидаемой настройкой; пустой список — всё верно. */
export function checkWebhookInfo(info: WebhookInfo, config: SetupConfig): string[] {
  const problems: string[] = [];
  if (info.url !== config.webhookUrl)
    problems.push(`webhook указывает на ${info.url || '(пусто)'}`);
  const updates = [...(info.allowed_updates ?? [])].sort().join(',');
  if (updates !== [...ALLOWED_UPDATES].sort().join(',')) {
    problems.push(`allowed_updates = [${updates}]`);
  }
  if (info.last_error_message)
    problems.push(`последняя ошибка доставки: ${info.last_error_message}`);
  return problems;
}

export async function runSetup(
  config: SetupConfig,
  fetchFn: Fetch,
  log: (line: string) => void,
): Promise<{ info: WebhookInfo; problems: string[] }> {
  for (const call of planCalls(config)) {
    await callBotApi(fetchFn, config.token, call.method, call.body);
    const lang = call.body.language_code ? ` (${String(call.body.language_code)})` : '';
    log(`✓ ${call.method}${lang}`);
  }
  const info = await callBotApi<WebhookInfo>(fetchFn, config.token, 'getWebhookInfo');
  return { info, problems: checkWebhookInfo(info, config) };
}
