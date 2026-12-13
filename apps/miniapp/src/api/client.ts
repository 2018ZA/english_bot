import { API_PREFIX, type AuthResponse, type ErrorCode } from '@english-bot/api-contract/client';

/** Ошибка API в формате `{error: {code, message, details}}` или сетевая ошибка (code = network). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode | 'network' | 'unknown',
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

export interface AuthProvider {
  /** initData текущего запуска; null вне Telegram. */
  initData(): string | null;
  appSessionId(): string;
  platform(): string;
}

type Listener = (auth: AuthResponse) => void;

/**
 * HTTP-клиент Mini App (FE-03). JWT хранится только в памяти; при 401 TOKEN_EXPIRED выполняется
 * один повторный POST /auth, параллельные запросы ждут его и повторяются.
 */
export class ApiClient {
  private token: string | null = null;
  private refreshing: Promise<AuthResponse> | null = null;
  private readonly listeners = new Set<Listener>();

  constructor(
    private readonly auth: AuthProvider,
    private readonly baseUrl = API_PREFIX,
    private readonly fetchImpl: typeof fetch = (...args) => fetch(...args),
  ) {}

  onAuthenticated(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  get accessToken(): string | null {
    return this.token;
  }

  /** POST /auth; одновременные вызовы разделяют один запрос. */
  authenticate(): Promise<AuthResponse> {
    this.refreshing ??= this.doAuthenticate().finally(() => {
      this.refreshing = null;
    });
    return this.refreshing;
  }

  private async doAuthenticate(): Promise<AuthResponse> {
    const initData = this.auth.initData();
    if (!initData) throw new ApiError(401, 'UNAUTHORIZED', 'Откройте приложение в Telegram');
    const res = await this.send(
      'POST',
      '/auth',
      { app_session_id: this.auth.appSessionId(), platform: this.auth.platform() },
      `tma ${initData}`,
    );
    const body = (await this.parse(res)) as AuthResponse;
    this.token = body.access_token;
    for (const l of this.listeners) l(body);
    return body;
  }

  async request<T>(method: string, path: string, body?: unknown, retried = false): Promise<T> {
    if (!this.token) await this.authenticate();
    const used = this.token;
    const res = await this.send(method, path, body, `Bearer ${used}`);
    if (res.status === 401 && !retried) {
      const err = await this.errorOf(res);
      if (err.code !== 'TOKEN_EXPIRED' && err.code !== 'UNAUTHORIZED') throw err;
      // Если токен уже обновил параллельный запрос — просто повторяем; иначе обновляем один раз.
      if (this.token === used) this.token = null;
      if (!this.token) await this.authenticate();
      return this.request<T>(method, path, body, true);
    }
    return (await this.parse(res)) as T;
  }

  get<T>(path: string): Promise<T> {
    return this.request<T>('GET', path);
  }

  post<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>('POST', path, body ?? {});
  }

  patch<T>(path: string, body: unknown): Promise<T> {
    return this.request<T>('PATCH', path, body);
  }

  delete<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>('DELETE', path, body);
  }

  /** Отправка при сворачивании приложения: fetch с keepalive (sendBeacon не умеет заголовки). */
  beacon(path: string, body: unknown): void {
    if (!this.token) return;
    void this.fetchImpl(`${this.baseUrl}${path}`, {
      method: 'POST',
      keepalive: true,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.token}` },
      body: JSON.stringify(body),
    }).catch(() => undefined);
  }

  private async send(
    method: string,
    path: string,
    body: unknown,
    authorization: string,
  ): Promise<Response> {
    try {
      return await this.fetchImpl(`${this.baseUrl}${path}`, {
        method,
        headers: {
          Authorization: authorization,
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new ApiError(0, 'network', 'Нет соединения');
    }
  }

  private async parse(res: Response): Promise<unknown> {
    if (!res.ok) throw await this.errorOf(res);
    if (res.status === 204) return null;
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  }

  private async errorOf(res: Response): Promise<ApiError> {
    try {
      const body = (await res.clone().json()) as {
        error?: { code: ErrorCode; message: string; details?: unknown };
      };
      if (body.error)
        return new ApiError(res.status, body.error.code, body.error.message, body.error.details);
    } catch {
      // тело не JSON (прокси, 502) — ниже общая ошибка
    }
    return new ApiError(
      res.status,
      res.status >= 500 ? 'INTERNAL_ERROR' : 'unknown',
      res.statusText,
    );
  }
}
