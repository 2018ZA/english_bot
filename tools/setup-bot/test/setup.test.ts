import { describe, expect, it, vi } from 'vitest';
import {
  BotApiError,
  callBotApi,
  checkWebhookInfo,
  planCalls,
  redact,
  resolveConfig,
  runSetup,
  type Fetch,
  type SetupConfig,
} from '../src/setup';

const TOKEN = `123456:${'A'.repeat(35)}`;
const SECRET = 'a'.repeat(32);
const env = {
  BOT_TOKEN: TOKEN,
  MINIAPP_URL: 'https://english.example.com/',
  TELEGRAM_WEBHOOK_SECRET: SECRET,
};

function config(): SetupConfig {
  return resolveConfig(env).config as SetupConfig;
}

function reply(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('resolveConfig', () => {
  it('builds the webhook URL from MINIAPP_URL', () => {
    expect(config()).toEqual({
      token: TOKEN,
      miniAppUrl: 'https://english.example.com',
      webhookUrl: 'https://english.example.com/api/v1/telegram/webhook',
      webhookSecret: SECRET,
      menuText: 'Учиться',
    });
  });

  it('accepts an explicit webhook URL and menu text', () => {
    const { config: c } = resolveConfig(env, {
      webhookUrl: 'https://api.example.com/api/v1/telegram/webhook',
      menuText: 'Открыть',
    });
    expect(c).toMatchObject({
      webhookUrl: 'https://api.example.com/api/v1/telegram/webhook',
      menuText: 'Открыть',
    });
  });

  it('lists every problem without echoing values', () => {
    const { config: c, errors } = resolveConfig(
      { BOT_TOKEN: 'nope', MINIAPP_URL: 'http://x', TELEGRAM_WEBHOOK_SECRET: 'short' },
      { webhookUrl: 'not a url' },
    );
    expect(c).toBeUndefined();
    expect(errors).toHaveLength(4);
    expect(errors.join(' ')).not.toContain('nope');
    expect(resolveConfig({}).errors).toHaveLength(3);
  });
});

describe('planCalls', () => {
  it('sets webhook, menu button and /start command', () => {
    const calls = planCalls(config());
    expect(calls.map((c) => c.method)).toEqual([
      'setWebhook',
      'setChatMenuButton',
      'setMyCommands',
      'setMyCommands',
    ]);
    expect(calls[0]?.body).toEqual({
      url: 'https://english.example.com/api/v1/telegram/webhook',
      secret_token: SECRET,
      allowed_updates: ['message', 'my_chat_member'],
      drop_pending_updates: false,
    });
    expect(calls[1]?.body).toEqual({
      menu_button: {
        type: 'web_app',
        text: 'Учиться',
        web_app: { url: 'https://english.example.com' },
      },
    });
    expect(calls[3]?.body.language_code).toBe('ru');
  });

  it('redacts the webhook secret', () => {
    const [webhook, menu] = planCalls(config()).map(redact);
    expect(JSON.stringify(webhook)).not.toContain(SECRET);
    expect(menu?.body).toEqual(planCalls(config())[1]?.body);
  });
});

describe('Bot API', () => {
  it('posts JSON and returns the result', async () => {
    const fetchFn = vi.fn<Fetch>().mockResolvedValue(reply({ ok: true, result: true }));
    await expect(callBotApi(fetchFn, TOKEN, 'setWebhook', { a: 1 })).resolves.toBe(true);
    const [url, init] = fetchFn.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`https://api.telegram.org/bot${TOKEN}/setWebhook`);
    expect(init.body).toBe('{"a":1}');
  });

  it('reports API errors and hides the token in network errors', async () => {
    const apiError = vi
      .fn<Fetch>()
      .mockResolvedValue(reply({ ok: false, error_code: 401, description: 'Unauthorized' }, 401));
    await expect(callBotApi(apiError, TOKEN, 'getMe')).rejects.toThrow('getMe: 401 Unauthorized');

    const notJson = vi.fn<Fetch>().mockResolvedValue(new Response('oops', { status: 502 }));
    await expect(callBotApi(notJson, TOKEN, 'getMe')).rejects.toThrow(
      'getMe: 502 неизвестная ошибка',
    );

    const network = vi
      .fn<Fetch>()
      .mockRejectedValue(new Error(`connect failed for /bot${TOKEN}/getMe`));
    const error = await callBotApi(network, TOKEN, 'getMe').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BotApiError);
    expect((error as Error).message).not.toContain(TOKEN);
    expect((error as Error).message).toContain('<BOT_TOKEN>');

    const odd = vi.fn<Fetch>().mockRejectedValue('boom');
    await expect(callBotApi(odd, TOKEN, 'getMe')).rejects.toThrow('getMe: ошибка сети');
  });

  it('runs all calls and checks getWebhookInfo', async () => {
    const info = {
      url: 'https://english.example.com/api/v1/telegram/webhook',
      pending_update_count: 0,
      allowed_updates: ['my_chat_member', 'message'],
    };
    const fetchFn = vi.fn<Fetch>(async (url) =>
      reply({ ok: true, result: url.endsWith('getWebhookInfo') ? info : true }),
    );
    const log = vi.fn();
    const result = await runSetup(config(), fetchFn, log);
    expect(fetchFn).toHaveBeenCalledTimes(5);
    expect(log.mock.calls.map((c) => c[0])).toEqual([
      '✓ setWebhook',
      '✓ setChatMenuButton',
      '✓ setMyCommands',
      '✓ setMyCommands (ru)',
    ]);
    expect(result.problems).toEqual([]);
  });

  it('flags a wrong webhook state', () => {
    expect(
      checkWebhookInfo(
        { url: '', pending_update_count: 3, last_error_message: 'Wrong response' },
        config(),
      ),
    ).toEqual([
      'webhook указывает на (пусто)',
      'allowed_updates = []',
      'последняя ошибка доставки: Wrong response',
    ]);
  });
});
