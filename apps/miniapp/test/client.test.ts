import { describe, expect, it, vi } from 'vitest';
import { ApiClient, ApiError } from '../src/api/client';

const authBody = (token: string) => ({
  access_token: token,
  expires_in: 3600,
  expires_at: '2026-12-13T12:00:00Z',
  user: { id: 1 },
  is_new: false,
  onboarding_required: false,
});

const json = (status: number, body: unknown) =>
  new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

function setup(handler: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) =>
    handler(String(url), init ?? {}),
  );
  const client = new ApiClient(
    {
      initData: () => 'query_id=1&hash=abc',
      appSessionId: () => '00000000-0000-4000-8000-000000000000',
      platform: () => 'ios',
    },
    '/api/v1',
    fetchImpl as unknown as typeof fetch,
  );
  return { client, fetchImpl };
}

describe('ApiClient', () => {
  it('авторизуется через initData и передаёт Bearer-токен', async () => {
    const { client, fetchImpl } = setup((url, init) => {
      if (url.endsWith('/auth')) {
        expect((init.headers as Record<string, string>).Authorization).toBe(
          'tma query_id=1&hash=abc',
        );
        expect(JSON.parse(init.body as string)).toEqual({
          app_session_id: '00000000-0000-4000-8000-000000000000',
          platform: 'ios',
        });
        return json(200, authBody('t1'));
      }
      expect((init.headers as Record<string, string>).Authorization).toBe('Bearer t1');
      return json(200, { ok: true });
    });
    await expect(client.get('/me')).resolves.toEqual({ ok: true });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('параллельные запросы при истёкшем токене делают один POST /auth', async () => {
    let auths = 0;
    const { client } = setup((url, init) => {
      if (url.endsWith('/auth')) {
        auths += 1;
        return json(200, authBody(`t${auths}`));
      }
      const auth = (init.headers as Record<string, string>).Authorization;
      if (auth === 'Bearer t1')
        return json(401, { error: { code: 'TOKEN_EXPIRED', message: 'expired' } });
      return json(200, { auth });
    });
    await client.authenticate();
    const results = await Promise.all([client.get('/a'), client.get('/b'), client.get('/c')]);
    expect(auths).toBe(2);
    expect(results).toEqual([{ auth: 'Bearer t2' }, { auth: 'Bearer t2' }, { auth: 'Bearer t2' }]);
  });

  it('повторяет запрос после 401 только один раз', async () => {
    const { client, fetchImpl } = setup((url) =>
      url.endsWith('/auth')
        ? json(200, authBody('t'))
        : json(401, { error: { code: 'TOKEN_EXPIRED', message: 'expired' } }),
    );
    await expect(client.get('/me')).rejects.toMatchObject({ status: 401, code: 'TOKEN_EXPIRED' });
    // auth, /me, auth, /me
    expect(fetchImpl).toHaveBeenCalledTimes(4);
  });

  it('не обновляет токен на 401 с другим кодом', async () => {
    const { client } = setup((url) =>
      url.endsWith('/auth')
        ? json(200, authBody('t'))
        : json(401, { error: { code: 'INIT_DATA_EXPIRED', message: 'old' } }),
    );
    await expect(client.get('/me')).rejects.toMatchObject({ code: 'INIT_DATA_EXPIRED' });
  });

  it('сетевую ошибку превращает в ApiError с кодом network', async () => {
    const { client } = setup(() => {
      throw new TypeError('Failed to fetch');
    });
    const error = await client.get('/me').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 0, code: 'network' });
  });

  it('разбирает тело ошибки API и 204 без тела', async () => {
    const { client } = setup((url, init) => {
      if (url.endsWith('/auth')) return json(200, authBody('t'));
      if (init.method === 'DELETE') return json(204, null);
      return json(409, {
        error: { code: 'NICKNAME_TAKEN', message: 'taken', details: { field: 'nickname' } },
      });
    });
    await expect(client.delete('/me', { confirm: true })).resolves.toBeNull();
    await expect(client.patch('/me', { nickname: 'abc' })).rejects.toMatchObject({
      status: 409,
      code: 'NICKNAME_TAKEN',
      details: { field: 'nickname' },
    });
  });

  it('ответ 502 без JSON даёт INTERNAL_ERROR', async () => {
    const { client } = setup((url) =>
      url.endsWith('/auth')
        ? json(200, authBody('t'))
        : new Response('<html>Bad gateway</html>', { status: 502 }),
    );
    await expect(client.get('/home')).rejects.toMatchObject({
      status: 502,
      code: 'INTERNAL_ERROR',
    });
  });

  it('без initData вход невозможен', async () => {
    const client = new ApiClient(
      { initData: () => null, appSessionId: () => 'x', platform: () => 'web' },
      '/api/v1',
      vi.fn(),
    );
    await expect(client.authenticate()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  });
});
